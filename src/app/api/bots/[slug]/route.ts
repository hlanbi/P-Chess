import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  assertSameOrigin,
  logSecurityEvent,
  MAX_CHALLENGES_PER_BOT,
  rateLimitExceededResponse,
  safeJsonParse,
} from "@/lib/security";
import { submitChallengeSchema } from "@/lib/validations";
import { evaluateBoardWhiteCp } from "@/lib/chess-engine";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug: rawSlug } = await params;
    const slug = rawSlug?.trim();
    if (!slug || slug.length > 64) {
      return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
    }

    const bot = await prisma.botProfile.findUnique({
      where: { slug },
      include: {
        user: { select: { displayName: true } },
        challenges: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });

    if (!bot || !bot.isPublic) {
      return NextResponse.json(
        { error: "This AI Clone is private or does not exist." },
        { status: 404 }
      );
    }

    const challengerWins = bot.challenges.filter(
      (c) => c.result === "win"
    ).length;
    const botWins = bot.challenges.filter((c) => c.result === "loss").length;
    const draws = bot.challenges.filter((c) => c.result === "draw").length;

    return NextResponse.json({
      bot: {
        id: bot.id,
        slug: bot.slug,
        botName: bot.botName,
        ownerDisplayName: bot.user.displayName,
        archetype: bot.archetype,
        estimatedElo: bot.estimatedElo,
        gamesAnalyzed: bot.gamesAnalyzed,
        confidence: bot.confidence,
        styleVector: safeJsonParse(bot.styleVector, {}),
        openingBook: safeJsonParse(bot.openingBook, {}),
        personaConfig: safeJsonParse(bot.personaConfig, {}),
        stats: {
          totalChallenges: bot.challenges.length,
          challengerWins,
          botWins,
          draws,
        },
        challenges: bot.challenges.map((c) => ({
          id: c.id,
          challengerName: c.challengerName,
          challengerColor: c.challengerColor,
          result: c.result,
          movesCount: c.movesCount,
          styleComparison: safeJsonParse(c.styleComparison, {}),
          createdAt: c.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error("[GET /api/bots/[slug]] Error:", error);
    return NextResponse.json(
      { error: "Failed to load challenge." },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const csrfBlocked = assertSameOrigin(req);
    if (csrfBlocked) return csrfBlocked;

    const ip = getClientIp(req);
    const rl = checkRateLimit(`challenge_post:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many requests. Please wait a few seconds.",
        { route: "POST /api/bots/[slug]", ip }
      );
    }

    const { slug: rawSlug } = await params;
    const slug = rawSlug?.trim();
    if (!slug || slug.length > 64) {
      return NextResponse.json({ error: "Invalid slug" }, { status: 400 });
    }

    const bot = await prisma.botProfile.findUnique({
      where: { slug },
      select: { id: true, isPublic: true },
    });

    if (!bot || !bot.isPublic) {
      return NextResponse.json({ error: "Clone not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = submitChallengeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid challenge payload" },
        { status: 400 }
      );
    }

    const { challengerName, challengerColor, result, pgn, challengerStyle } =
      parsed.data;

    // Server-side verification of PGN legality via chess.js
    const verifier = new Chess();
    try {
      verifier.loadPgn(pgn);
    } catch {
      return NextResponse.json(
        { error: "Submitted game PGN is invalid." },
        { status: 400 }
      );
    }

    const history = verifier.history();
    if (history.length < 4) {
      return NextResponse.json(
        { error: "Game must have at least 2 full moves to be recorded." },
        { status: 400 }
      );
    }

    // Server-side verification of game outcome consistency
    if (verifier.isCheckmate()) {
      const matedColor = verifier.turn(); // "w" | "b"
      const expectedResult = matedColor === challengerColor ? "loss" : "win";
      if (result !== expectedResult) {
        logSecurityEvent("challenge_anticheat_rejected", {
          reason: "checkmate-mismatch",
          slug,
          ip,
        });
        return NextResponse.json(
          { error: "Declared result does not match the checkmate in the PGN." },
          { status: 400 }
        );
      }
    } else if (verifier.isDraw()) {
      if (result !== "draw") {
        logSecurityEvent("challenge_anticheat_rejected", {
          reason: "draw-mismatch",
          slug,
          ip,
        });
        return NextResponse.json(
          { error: "PGN ends in a draw; declared result is inconsistent." },
          { status: 400 }
        );
      }
    } else if (result === "win") {
      // Non-mate win (e.g. clock flag): require at least 8 plies and non-losing board evaluation
      if (history.length < 8) {
        logSecurityEvent("challenge_anticheat_rejected", {
          reason: "short-non-mate-win",
          slug,
          ip,
        });
        return NextResponse.json(
          { error: "A non-checkmate win requires at least 4 full moves." },
          { status: 400 }
        );
      }
      const whiteEvalCp = evaluateBoardWhiteCp(verifier);
      const challengerEvalCp =
        challengerColor === "w" ? whiteEvalCp : -whiteEvalCp;
      if (challengerEvalCp < -400) {
        logSecurityEvent("challenge_anticheat_rejected", {
          reason: "losing-position-win-claim",
          slug,
          ip,
        });
        return NextResponse.json(
          { error: "Losing final position is incompatible with a win claim." },
          { status: 400 }
        );
      }
    }

    // FIFO storage cap per bot to prevent unbounded DB growth (CWE-770)
    const existingChallengesCount = await prisma.challengeMatch.count({
      where: { botProfileId: bot.id },
    });
    if (existingChallengesCount >= MAX_CHALLENGES_PER_BOT) {
      const overflow = await prisma.challengeMatch.findMany({
        where: { botProfileId: bot.id },
        orderBy: { createdAt: "asc" },
        take: existingChallengesCount - MAX_CHALLENGES_PER_BOT + 1,
        select: { id: true },
      });
      if (overflow.length > 0) {
        await prisma.challengeMatch.deleteMany({
          where: { id: { in: overflow.map((c) => c.id) } },
        });
      }
    }

    const created = await prisma.challengeMatch.create({
      data: {
        botProfileId: bot.id,
        challengerName,
        challengerColor,
        result,
        movesCount: Math.ceil(history.length / 2),
        pgn,
        styleComparison: JSON.stringify(challengerStyle ?? {}),
      },
    });

    return NextResponse.json({
      challenge: {
        id: created.id,
        challengerName: created.challengerName,
        challengerColor: created.challengerColor,
        result: created.result,
        movesCount: created.movesCount,
        styleComparison: challengerStyle ?? {},
        createdAt: created.createdAt,
      },
    });
  } catch (error) {
    console.error("[POST /api/bots/[slug]] Error:", error);
    return NextResponse.json(
      { error: "Unable to record challenge." },
      { status: 500 }
    );
  }
}
