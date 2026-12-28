import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { prisma } from "@/lib/db";
import { getCurrentSessionUser } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  assertSameOrigin,
  logSecurityEvent,
  MAX_GAMES_PER_USER,
  PRIVATE_NO_STORE_HEADERS,
  rateLimitExceededResponse,
  safeJsonParse,
} from "@/lib/security";
import { createGameSchema } from "@/lib/validations";
import {
  analyzeSingleMoveTelemetry,
  computeGameSummaryStats,
} from "@/lib/chess-engine";
import { detectOpening } from "@/lib/openings";
import type { MoveTelemetry } from "@/types/chess";

export const maxDuration = 30;

export async function GET() {
  try {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json(
        { games: [] },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const rawGames = await prisma.game.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const games = rawGames.map((g) => ({
      id: g.id,
      pgn: g.pgn,
      playerColor: g.playerColor,
      result: g.result,
      source: g.source,
      aiLevel: g.aiLevel,
      openingName: g.openingName,
      movesCount: g.movesCount,
      summaryStats: safeJsonParse(g.summaryStats, {}),
      moveMetrics: safeJsonParse(g.moveMetrics, []),
      createdAt: g.createdAt,
    }));

    return NextResponse.json({ games }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    console.error("[GET /api/games] Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch games." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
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

    const rl = checkRateLimit(`games_post:${user.id}`, 30, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many games submitted at once. Please wait a moment.",
        { route: "POST /api/games", userId: user.id }
      );
    }

    if (user.gamesCount >= MAX_GAMES_PER_USER) {
      logSecurityEvent("storage_quota_reached", {
        route: "POST /api/games",
        userId: user.id,
        limit: MAX_GAMES_PER_USER,
      });
      return NextResponse.json(
        {
          error: `Game storage limit reached (${MAX_GAMES_PER_USER} games max per profile). Clear older games to add new ones.`,
        },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const body = await req.json();
    const parsed = createGameSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid game data" },
        { status: 400 }
      );
    }

    const { pgn, playerColor, result, source, aiLevel, moveMetrics } =
      parsed.data;

    // Server-side verification of PGN legality via chess.js
    const verifier = new Chess();
    try {
      verifier.loadPgn(pgn);
    } catch {
      return NextResponse.json(
        { error: "Submitted PGN is invalid or contains illegal moves." },
        { status: 400 }
      );
    }

    const historyVerbose = verifier.history({ verbose: true });
    if (historyVerbose.length < 4) {
      return NextResponse.json(
        { error: "Game must contain at least 2 full moves (4 plies) to be analyzed." },
        { status: 400 }
      );
    }

    const movesSan = historyVerbose.map((m) => m.san);
    const opening = detectOpening(movesSan);

    // Server-authoritative telemetry computation (prevents client-side cpLoss/ELO spoofing)
    // Preserves only bounded thinking time (timeSpentMs) if provided by the client for matching plies
    const telemetry: MoveTelemetry[] = [];
    const replay = new Chess();
    for (let i = 0; i < historyVerbose.length; i++) {
      const fenBefore = replay.fen();
      const moveSan = historyVerbose[i].san;
      const clientMetric =
        moveMetrics && moveMetrics[i]?.san === moveSan ? moveMetrics[i] : null;
      const timeSpentMs = clientMetric ? clientMetric.timeSpentMs : 3500;

      const item = analyzeSingleMoveTelemetry(
        fenBefore,
        moveSan,
        timeSpentMs,
        i + 1,
        1
      );
      if (item) telemetry.push(item);
      replay.move(moveSan);
    }

    const summaryStats = computeGameSummaryStats(
      telemetry,
      playerColor,
      movesSan
    );

    const created = await prisma.game.create({
      data: {
        userId: user.id,
        pgn,
        playerColor,
        result,
        source,
        aiLevel: aiLevel ?? null,
        openingName: opening.name,
        movesCount: Math.ceil(movesSan.length / 2),
        moveMetrics: JSON.stringify(telemetry),
        summaryStats: JSON.stringify(summaryStats),
      },
    });

    return NextResponse.json(
      {
        game: {
          id: created.id,
          openingName: created.openingName,
          movesCount: created.movesCount,
          result: created.result,
          summaryStats,
        },
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[POST /api/games] Error:", error);
    return NextResponse.json(
      { error: "Unable to save game." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const csrfBlocked = assertSameOrigin(req);
    if (csrfBlocked) return csrfBlocked;

    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const rl = checkRateLimit(`games_delete:${user.id}`, 20, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many delete requests. Please wait a moment.",
        { route: "DELETE /api/games", userId: user.id }
      );
    }

    const clearAll = req.nextUrl.searchParams.get("all") === "true";
    if (clearAll) {
      const deleted = await prisma.game.deleteMany({
        where: { userId: user.id },
      });
      logSecurityEvent("games_bulk_deleted", {
        userId: user.id,
        deletedCount: deleted.count,
      });
      return NextResponse.json(
        { deletedAll: true, count: deleted.count },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const gameId = req.nextUrl.searchParams.get("id");
    if (!gameId) {
      return NextResponse.json({ error: "Missing game ID" }, { status: 400 });
    }

    const existing = await prisma.game.findUnique({
      where: { id: gameId },
      select: { userId: true },
    });

    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Game not found" }, { status: 404 });
    }

    await prisma.game.delete({ where: { id: gameId } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[DELETE /api/games] Error:", error);
    return NextResponse.json(
      { error: "Failed to delete game." },
      { status: 500 }
    );
  }
}
