import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentSessionUser } from "@/lib/session";
import { checkRateLimit, createSafeSlug } from "@/lib/rate-limit";
import {
  assertSameOrigin,
  PRIVATE_NO_STORE_HEADERS,
  rateLimitExceededResponse,
  safeJsonParse,
} from "@/lib/security";
import { updateBotVisibilitySchema } from "@/lib/validations";
import { buildBotProfileFromGames, GameInputForClone } from "@/lib/clone-engine";
import type { PlayerColor } from "@/types/chess";

export async function GET(req: NextRequest) {
  try {
    const isPublicList = req.nextUrl.searchParams.get("public") === "true";
    if (isPublicList) {
      const publicBots = await prisma.botProfile.findMany({
        where: { isPublic: true },
        orderBy: [{ estimatedElo: "desc" }, { updatedAt: "desc" }],
        take: 50,
        include: {
          user: {
            select: { displayName: true },
          },
          challenges: {
            select: { result: true },
          },
        },
      });

      return NextResponse.json({
        publicBots: publicBots.map((b) => {
          const totalChallenges = b.challenges.length;
          const challengerWins = b.challenges.filter(
            (c) => c.result === "win"
          ).length;
          const botWins = b.challenges.filter(
            (c) => c.result === "loss"
          ).length;
          const draws = b.challenges.filter((c) => c.result === "draw").length;
          const botWinRatePct =
            totalChallenges > 0
              ? Math.round(((botWins + draws * 0.5) / totalChallenges) * 100)
              : null;
          const persona = safeJsonParse<Record<string, unknown>>(
            b.personaConfig,
            {}
          );

          return {
            id: b.id,
            slug: b.slug,
            botName: b.botName,
            ownerDisplayName: b.user.displayName,
            archetype: b.archetype,
            archetypeSubtitle:
              typeof persona.archetypeSubtitle === "string"
                ? persona.archetypeSubtitle
                : "",
            bio: typeof persona.bio === "string" ? persona.bio : "",
            traits: Array.isArray(persona.traits)
              ? persona.traits.slice(0, 4)
              : [],
            estimatedElo: b.estimatedElo,
            gamesAnalyzed: b.gamesAnalyzed,
            confidence: b.confidence,
            styleVector: safeJsonParse(b.styleVector, {}),
            challengesCount: totalChallenges,
            stats: {
              totalChallenges,
              challengerWins,
              botWins,
              draws,
              botWinRatePct,
            },
            updatedAt: b.updatedAt,
          };
        }),
      });
    }

    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json(
        { bot: null, gamesCount: 0 },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const bot = await prisma.botProfile.findUnique({
      where: { userId: user.id },
      include: {
        challenges: {
          orderBy: { createdAt: "desc" },
          take: 25,
        },
      },
    });

    if (!bot) {
      return NextResponse.json(
        { bot: null, gamesCount: user.gamesCount },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        gamesCount: user.gamesCount,
        bot: {
          id: bot.id,
          slug: bot.slug,
          botName: bot.botName,
          archetype: bot.archetype,
          estimatedElo: bot.estimatedElo,
          gamesAnalyzed: bot.gamesAnalyzed,
          confidence: bot.confidence,
          styleVector: safeJsonParse(bot.styleVector, {}),
          openingBook: safeJsonParse(bot.openingBook, {}),
          personaConfig: safeJsonParse(bot.personaConfig, {}),
          isPublic: bot.isPublic,
          updatedAt: bot.updatedAt,
          challenges: bot.challenges.map((c) => ({
            id: c.id,
            challengerName: c.challengerName,
            challengerColor: c.challengerColor,
            result: c.result,
            movesCount: c.movesCount,
            createdAt: c.createdAt,
          })),
        },
      },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[GET /api/bots] Error:", error);
    return NextResponse.json(
      { error: "Failed to load AI Clone." },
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
        { error: "Unauthenticated" },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const rl = checkRateLimit(`bots_post:${user.id}`, 15, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many calibration requests. Please wait a few seconds.",
        { route: "POST /api/bots", userId: user.id }
      );
    }

    const rawGames = await prisma.game.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    if (rawGames.length < 1) {
      return NextResponse.json(
        {
          error:
            "Import your Lichess/Chess.com games or play at least 1 game before generating your AI Clone.",
        },
        { status: 400 }
      );
    }

    const gameInputs: GameInputForClone[] = rawGames.map((g) => ({
      pgn: g.pgn,
      playerColor: (g.playerColor === "b" ? "b" : "w") as PlayerColor,
      result: g.result,
      openingName: g.openingName,
      moveMetrics: safeJsonParse(g.moveMetrics, []),
      summaryStats: safeJsonParse(
        g.summaryStats,
        {} as GameInputForClone["summaryStats"]
      ),
    }));

    const built = buildBotProfileFromGames(gameInputs, user.displayName);

    const existing = await prisma.botProfile.findUnique({
      where: { userId: user.id },
    });

    const slug = existing?.slug ?? createSafeSlug(user.displayName);
    const botName = `Clone de ${user.displayName}`;

    const saved = await prisma.botProfile.upsert({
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
      include: {
        challenges: {
          orderBy: { createdAt: "desc" },
          take: 25,
        },
      },
    });

    return NextResponse.json({
      bot: {
        id: saved.id,
        slug: saved.slug,
        botName: saved.botName,
        archetype: saved.archetype,
        estimatedElo: saved.estimatedElo,
        gamesAnalyzed: saved.gamesAnalyzed,
        confidence: saved.confidence,
        styleVector: built.styleVector,
        openingBook: built.openingBook,
        personaConfig: built.personaConfig,
        isPublic: saved.isPublic,
        updatedAt: saved.updatedAt,
        challenges: saved.challenges,
      },
    });
  } catch (error) {
    console.error("[POST /api/bots] Error:", error);
    return NextResponse.json(
      { error: "Failed to generate AI Clone." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const csrfBlocked = assertSameOrigin(req);
    if (csrfBlocked) return csrfBlocked;

    const user = await getCurrentSessionUser();
    if (!user) {
      return NextResponse.json(
        { error: "Unauthenticated" },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const rl = checkRateLimit(`bots_patch:${user.id}`, 20, 60_000);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Too many visibility update requests. Please wait a moment.",
        { route: "PATCH /api/bots", userId: user.id }
      );
    }

    const body = await req.json();
    const parsed = updateBotVisibilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid visibility parameter." },
        { status: 400, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const existing = await prisma.botProfile.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "No AI Clone found for this profile." },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const updated = await prisma.botProfile.update({
      where: { userId: user.id },
      data: { isPublic: parsed.data.isPublic },
      select: { id: true, slug: true, isPublic: true },
    });

    return NextResponse.json(
      { bot: updated },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[PATCH /api/bots] Error:", error);
    return NextResponse.json(
      { error: "Unable to update clone visibility." },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
