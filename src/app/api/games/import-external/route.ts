import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { prisma } from "@/lib/db";
import { getCurrentSessionUser } from "@/lib/session";
import { checkRateLimit, createSafeSlug } from "@/lib/rate-limit";
import {
  assertSameOrigin,
  MAX_EXTERNAL_PGN_BYTES,
  MAX_GAMES_PER_USER,
  PRIVATE_NO_STORE_HEADERS,
  rateLimitExceededResponse,
  safeJsonParse,
} from "@/lib/security";
import { externalImportSchema } from "@/lib/validations";
import {
  parseAndAnalyzePgn,
  parsePgnFast,
  splitMultiPgn,
} from "@/lib/pgn-importer";
import { computeGameSummaryStats } from "@/lib/chess-engine";
import { detectOpening } from "@/lib/openings";
import { buildBotProfileFromGames, GameInputForClone } from "@/lib/clone-engine";
import type { PlayerColor } from "@/types/chess";

export const maxDuration = 60;

const USER_AGENT = "P-Chess/2.0 (StyleCloningEngine; +https://pchess-six.vercel.app)";
const CHESSCOM_ARCHIVE_REGEX =
  /^https:\/\/api\.chess\.com\/pub\/player\/[a-z0-9_-]+\/games\/\d{4}\/\d{2}$/i;
/**
 * Number of most recent games receiving full per-move Multi-PV telemetry (ACPL, Blunder Trainer).
 * Remaining games (up to 80 total) use ultra-fast structural + [%clk] parsing (<2ms/game)
 * to build a deep, faithful OpeningTrie and OpeningSetupDNA without timing out serverless requests.
 */
const DEEP_TELEMETRY_GAME_LIMIT = 8;

async function fetchLichessPgns(
  username: string,
  maxGames: number,
  perfType: string
): Promise<{ pgns: string[]; error?: string }> {
  const url = new URL(
    `https://lichess.org/api/games/user/${encodeURIComponent(username)}`
  );
  url.searchParams.set("max", String(maxGames));
  url.searchParams.set("moves", "true");
  url.searchParams.set("tags", "true");
  url.searchParams.set("clocks", "true");
  url.searchParams.set("evals", "false");
  if (perfType !== "all") {
    url.searchParams.set("perfType", perfType);
  }

  const res = await fetch(url.toString(), {
    headers: {
      Accept: "application/x-chess-pgn",
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (res.status === 404) {
    return {
      pgns: [],
      error: `Lichess profile "${username}" was not found.`,
    };
  }
  if (!res.ok) {
    return {
      pgns: [],
      error: `Lichess API responded with status ${res.status}.`,
    };
  }

  const contentLength = parseInt(res.headers.get("content-length") || "0", 10);
  if (contentLength > MAX_EXTERNAL_PGN_BYTES) {
    return {
      pgns: [],
      error: "Lichess response exceeded the safe size limit.",
    };
  }

  const rawText = (await res.text()).slice(0, MAX_EXTERNAL_PGN_BYTES);
  const pgns = splitMultiPgn(rawText, maxGames);
  return { pgns };
}

interface ChessComGameItem {
  pgn?: string;
  rules?: string;
  time_class?: string;
  end_time?: number;
}

async function fetchChessComPgns(
  username: string,
  maxGames: number,
  perfType: string
): Promise<{ pgns: string[]; error?: string }> {
  const cleanUser = username.toLowerCase();
  const archivesUrl = `https://api.chess.com/pub/player/${encodeURIComponent(
    cleanUser
  )}/games/archives`;

  const archRes = await fetch(archivesUrl, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (archRes.status === 404) {
    return {
      pgns: [],
      error: `Chess.com profile "${username}" was not found.`,
    };
  }
  if (!archRes.ok) {
    return {
      pgns: [],
      error: `Chess.com API responded with status ${archRes.status}.`,
    };
  }

  const archData = (await archRes.json()) as { archives?: string[] };
  const archives = archData.archives ?? [];
  if (archives.length === 0) {
    return {
      pgns: [],
      error: `No public game archives found on Chess.com for "${username}".`,
    };
  }

  // Inspect up to the 12 most recent monthly archives so up to 150 games can be collected easily
  const recentArchives = archives.slice(-12).reverse();
  const collectedPgns: string[] = [];

  for (const archiveUrl of recentArchives) {
    if (collectedPgns.length >= maxGames) break;
    // SSRF safeguard: strictly verify archive URL format and origin
    if (!CHESSCOM_ARCHIVE_REGEX.test(archiveUrl)) continue;

    const monthRes = await fetch(archiveUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!monthRes.ok) continue;

    const monthData = (await monthRes.json()) as { games?: ChessComGameItem[] };
    const gamesList = (monthData.games ?? [])
      .filter((g) => {
        if (g.rules !== "chess" || typeof g.pgn !== "string" || !g.pgn.trim()) {
          return false;
        }
        if (perfType === "all") return true;
        if (perfType === "classical") {
          return g.time_class === "daily" || g.time_class === "rapid";
        }
        return g.time_class === perfType;
      })
      .sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0));

    for (const game of gamesList) {
      if (collectedPgns.length >= maxGames) break;
      if (game.pgn) {
        collectedPgns.push(game.pgn);
      }
    }
  }

  return { pgns: collectedPgns };
}

export async function POST(req: NextRequest) {
  try {
    const csrfBlocked = assertSameOrigin(req);
    if (csrfBlocked) return csrfBlocked;

    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Invalid session. Please reload the page." },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const rl = checkRateLimit(`ext_import:${user.id}`, 10, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many automatic imports. Please wait a few seconds.",
        { route: "POST /api/games/import-external", userId: user.id }
      );
    }

    const body = await req.json();
    const parsed = externalImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Invalid import parameters",
        },
        { status: 400 }
      );
    }

    const {
      platform,
      username,
      maxGames,
      perfType,
      autoSyncClone,
      replaceExisting,
    } = parsed.data;

    const fetchResult =
      platform === "lichess"
        ? await fetchLichessPgns(username, maxGames, perfType)
        : await fetchChessComPgns(username, maxGames, perfType);

    if (fetchResult.error) {
      return NextResponse.json({ error: fetchResult.error }, { status: 404 });
    }

    if (fetchResult.pgns.length === 0) {
      return NextResponse.json(
        {
          error: `No recent public games found for "${username}" on ${
            platform === "lichess" ? "Lichess" : "Chess.com"
          }.`,
        },
        { status: 404 }
      );
    }

    // Optional clean slate: remove previous games (e.g. AI Arena tests or style packs)
    // so the generated Clone is 100% pure on this Lichess/Chess.com account.
    if (replaceExisting) {
      await prisma.game.deleteMany({ where: { userId: user.id } });
    }

    const existingGames = replaceExisting
      ? []
      : await prisma.game.findMany({
          where: { userId: user.id },
          select: { pgn: true },
          take: 250,
        });
    const existingPgns = new Set(existingGames.map((g) => g.pgn.trim()));

    const sourceTag =
      platform === "lichess" ? "lichess_import" : "chesscom_import";

    let importedCount = 0;
    let skippedDuplicates = 0;
    let deepAnalyzedCount = 0;

    const rowsToInsert: Array<{
      userId: string;
      pgn: string;
      playerColor: string;
      result: string;
      source: string;
      aiLevel: null;
      openingName: string;
      movesCount: number;
      moveMetrics: string;
      summaryStats: string;
    }> = [];

    for (const rawPgn of fetchResult.pgns) {
      const useDeepAnalysis = deepAnalyzedCount < DEEP_TELEMETRY_GAME_LIMIT;
      const analyzed = useDeepAnalysis
        ? parseAndAnalyzePgn(rawPgn, "w", username)
        : parsePgnFast(rawPgn, "w", username);
      if (!analyzed) continue;

      const normalizedPgn = analyzed.pgn.trim();
      if (existingPgns.has(normalizedPgn)) {
        skippedDuplicates++;
        continue;
      }

      const verifier = new Chess();
      try {
        verifier.loadPgn(analyzed.pgn);
      } catch {
        continue;
      }

      const movesSan = verifier.history();
      if (movesSan.length < 4) continue;

      const opening = detectOpening(movesSan);
      const summaryStats = useDeepAnalysis
        ? {
            ...computeGameSummaryStats(
              analyzed.moveMetrics,
              analyzed.playerColor,
              movesSan
            ),
            ...(analyzed.playerElo ? { playerElo: analyzed.playerElo } : {}),
          }
        : analyzed.summaryStats ??
          computeGameSummaryStats([], analyzed.playerColor, movesSan);

      rowsToInsert.push({
        userId: user.id,
        pgn: analyzed.pgn,
        playerColor: analyzed.playerColor,
        result: analyzed.result,
        source: sourceTag,
        aiLevel: null,
        openingName: opening.name,
        movesCount: Math.ceil(movesSan.length / 2),
        moveMetrics: JSON.stringify(analyzed.moveMetrics),
        summaryStats: JSON.stringify(summaryStats),
      });

      existingPgns.add(normalizedPgn);
      importedCount++;
      if (useDeepAnalysis) deepAnalyzedCount++;
    }

    if (rowsToInsert.length > 0) {
      const remainingSlots = Math.max(
        0,
        MAX_GAMES_PER_USER - existingGames.length
      );
      const boundedRows = rowsToInsert.slice(0, remainingSlots);
      importedCount = boundedRows.length;
      if (boundedRows.length > 0) {
        await prisma.game.createMany({ data: boundedRows });
      }
    }

    // Automatically synchronize the user's Clone Bot if requested and at least 1 game is stored
    let cloneSynced = false;
    let botInfo: {
      slug: string;
      archetype: string;
      estimatedElo: number;
      gamesAnalyzed: number;
      whiteGamesCount: number;
      blackGamesCount: number;
      openingFidelityPct: number;
    } | null = null;

    const allUserGames = await prisma.game.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    if (autoSyncClone && allUserGames.length >= 1) {
      const gameInputs: GameInputForClone[] = allUserGames.map((g) => ({
        pgn: g.pgn,
        playerColor: (g.playerColor === "b" ? "b" : "w") as PlayerColor,
        result: g.result,
        openingName: g.openingName,
        moveMetrics: safeJsonParse(g.moveMetrics, []),
        summaryStats: safeJsonParse(g.summaryStats, {} as GameInputForClone["summaryStats"]),
      }));

      const displayLabel =
        user.displayName.startsWith("Invité") ||
        user.displayName.startsWith("Joueur") ||
        user.displayName.startsWith("Player")
          ? username
          : user.displayName;

      const built = buildBotProfileFromGames(gameInputs, displayLabel);
      const existingBot = await prisma.botProfile.findUnique({
        where: { userId: user.id },
      });

      const slug = existingBot?.slug ?? createSafeSlug(displayLabel);
      const botName = `Clone de ${displayLabel}`;

      const savedBot = await prisma.botProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          slug,
          botName,
          archetype: built.archetype,
          estimatedElo: built.estimatedElo,
          gamesAnalyzed: built.gamesAnalyzed,
          confidence: built.confidence,
          styleVector: JSON.stringify(built.styleVector),
          openingBook: JSON.stringify(built.openingBook),
          personaConfig: JSON.stringify(built.personaConfig),
          isPublic: true,
        },
        update: {
          botName,
          archetype: built.archetype,
          estimatedElo: built.estimatedElo,
          gamesAnalyzed: built.gamesAnalyzed,
          confidence: built.confidence,
          styleVector: JSON.stringify(built.styleVector),
          openingBook: JSON.stringify(built.openingBook),
          personaConfig: JSON.stringify(built.personaConfig),
        },
      });

      cloneSynced = true;
      botInfo = {
        slug: savedBot.slug,
        archetype: savedBot.archetype,
        estimatedElo: savedBot.estimatedElo,
        gamesAnalyzed: savedBot.gamesAnalyzed,
        whiteGamesCount: built.styleVector.behavioralDna?.whiteGamesCount ?? 0,
        blackGamesCount: built.styleVector.behavioralDna?.blackGamesCount ?? 0,
        openingFidelityPct:
          built.styleVector.behavioralDna?.openingFidelityPct ?? 50,
      };
    }

    return NextResponse.json(
      {
        platform,
        username,
        importedCount,
        deepAnalyzedCount,
        skippedDuplicates,
        replacedPrevious: replaceExisting,
        totalGames: allUserGames.length,
        cloneSynced,
        bot: botInfo,
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[POST /api/games/import-external] Error:", error);
    return NextResponse.json(
      {
        error:
          "Unable to reach the external platform or analyze the imported games.",
      },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
