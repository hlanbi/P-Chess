import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { prisma } from "@/lib/db";
import { getCurrentSessionUser } from "@/lib/session";
import { checkRateLimit, createSafeSlug } from "@/lib/rate-limit";
import { externalImportSchema } from "@/lib/validations";
import { parseAndAnalyzePgn, splitMultiPgn } from "@/lib/pgn-importer";
import { computeGameSummaryStats } from "@/lib/chess-engine";
import { detectOpening } from "@/lib/openings";
import { buildBotProfileFromGames, GameInputForClone } from "@/lib/clone-engine";
import type { PlayerColor } from "@/types/chess";

const USER_AGENT = "P-Chess/1.0 (StyleCloningEngine; +http://localhost:3000)";
const CHESSCOM_ARCHIVE_REGEX =
  /^https:\/\/api\.chess\.com\/pub\/player\/[a-z0-9_-]+\/games\/\d{4}\/\d{2}$/i;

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
    signal: AbortSignal.timeout(10_000),
  });

  if (res.status === 404) {
    return {
      pgns: [],
      error: `Le profil Lichess « ${username} » est introuvable.`,
    };
  }
  if (!res.ok) {
    return {
      pgns: [],
      error: `L'API Lichess a répondu avec le statut ${res.status}.`,
    };
  }

  const rawText = await res.text();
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
    signal: AbortSignal.timeout(10_000),
  });

  if (archRes.status === 404) {
    return {
      pgns: [],
      error: `Le profil Chess.com « ${username} » est introuvable.`,
    };
  }
  if (!archRes.ok) {
    return {
      pgns: [],
      error: `L'API Chess.com a répondu avec le statut ${archRes.status}.`,
    };
  }

  const archData = (await archRes.json()) as { archives?: string[] };
  const archives = archData.archives ?? [];
  if (archives.length === 0) {
    return {
      pgns: [],
      error: `Aucune archive de parties publiques trouvée sur Chess.com pour « ${username} ».`,
    };
  }

  // Inspect up to the 2 most recent monthly archives
  const recentArchives = archives.slice(-2).reverse();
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
      signal: AbortSignal.timeout(10_000),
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
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Session invalide. Rechargez la page." },
        { status: 401 }
      );
    }

    const rl = checkRateLimit(`ext_import:${user.id}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error:
            "Trop d'imports automatiques rapprochés. Patientez quelques secondes.",
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = externalImportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Paramètres d'importation invalides",
        },
        { status: 400 }
      );
    }

    const { platform, username, maxGames, perfType, autoSyncClone } =
      parsed.data;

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
          error: `Aucune partie publique récente trouvée pour « ${username} » sur ${
            platform === "lichess" ? "Lichess" : "Chess.com"
          }.`,
        },
        { status: 404 }
      );
    }

    // Deduplicate against already stored games for this user
    const existingGames = await prisma.game.findMany({
      where: { userId: user.id },
      select: { pgn: true },
      take: 200,
    });
    const existingPgns = new Set(existingGames.map((g) => g.pgn.trim()));

    const sourceTag =
      platform === "lichess" ? "lichess_import" : "chesscom_import";

    let importedCount = 0;
    let skippedDuplicates = 0;

    for (const rawPgn of fetchResult.pgns) {
      const analyzed = parseAndAnalyzePgn(rawPgn, "w", username);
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
      const summaryStats = computeGameSummaryStats(
        analyzed.moveMetrics,
        analyzed.playerColor,
        movesSan
      );

      await prisma.game.create({
        data: {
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
        },
      });

      existingPgns.add(normalizedPgn);
      importedCount++;
    }

    // Automatically synchronize the user's Clone Bot if requested and at least 1 game is stored
    let cloneSynced = false;
    let botInfo: {
      slug: string;
      archetype: string;
      estimatedElo: number;
      gamesAnalyzed: number;
    } | null = null;

    const allUserGames = await prisma.game.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    if (autoSyncClone && allUserGames.length >= 1) {
      const gameInputs: GameInputForClone[] = allUserGames.map((g) => ({
        pgn: g.pgn,
        playerColor: (g.playerColor === "b" ? "b" : "w") as PlayerColor,
        result: g.result,
        openingName: g.openingName,
        moveMetrics: JSON.parse(g.moveMetrics || "[]"),
        summaryStats: JSON.parse(g.summaryStats || "{}"),
      }));

      const displayLabel =
        user.displayName.startsWith("Invité") ||
        user.displayName.startsWith("Joueur")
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
      };
    }

    return NextResponse.json({
      platform,
      username,
      importedCount,
      skippedDuplicates,
      totalGames: allUserGames.length,
      cloneSynced,
      bot: botInfo,
    });
  } catch (error) {
    console.error("[POST /api/games/import-external] Error:", error);
    return NextResponse.json(
      {
        error:
          "Impossible de contacter la plateforme externe ou d'analyser les parties.",
      },
      { status: 500 }
    );
  }
}
