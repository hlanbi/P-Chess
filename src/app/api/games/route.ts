import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { prisma } from "@/lib/db";
import { getCurrentSessionUser } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { createGameSchema } from "@/lib/validations";
import {
  analyzeSingleMoveTelemetry,
  computeGameSummaryStats,
} from "@/lib/chess-engine";
import { detectOpening } from "@/lib/openings";
import type { MoveTelemetry } from "@/types/chess";

export async function GET() {
  try {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json({ games: [] });
    }

    const rawGames = await prisma.game.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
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
      summaryStats: JSON.parse(g.summaryStats || "{}"),
      moveMetrics: JSON.parse(g.moveMetrics || "[]"),
      createdAt: g.createdAt,
    }));

    return NextResponse.json({ games });
  } catch (error) {
    console.error("[GET /api/games] Error:", error);
    return NextResponse.json(
      { error: "Erreur lors de la récupération des parties" },
      { status: 500 }
    );
  }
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

    const rl = checkRateLimit(`games_post:${user.id}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de parties soumises simultanément." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = createGameSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données de partie invalides" },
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
        { error: "Le format PGN soumis est invalide ou contient des coups illégaux." },
        { status: 400 }
      );
    }

    const historyVerbose = verifier.history({ verbose: true });
    if (historyVerbose.length < 4) {
      return NextResponse.json(
        { error: "La partie doit contenir au moins 2 coups complets (4 demi-coups) pour être analysée." },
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

    return NextResponse.json({
      game: {
        id: created.id,
        openingName: created.openingName,
        movesCount: created.movesCount,
        result: created.result,
        summaryStats,
      },
    });
  } catch (error) {
    console.error("[POST /api/games] Error:", error);
    return NextResponse.json(
      { error: "Impossible d'enregistrer la partie" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const gameId = req.nextUrl.searchParams.get("id");
    if (!gameId) {
      return NextResponse.json({ error: "ID manquant" }, { status: 400 });
    }

    const existing = await prisma.game.findUnique({
      where: { id: gameId },
      select: { userId: true },
    });

    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: "Partie introuvable" }, { status: 404 });
    }

    await prisma.game.delete({ where: { id: gameId } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("[DELETE /api/games] Error:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression" },
      { status: 500 }
    );
  }
}
