import { NextRequest, NextResponse } from "next/server";
import { Chess } from "chess.js";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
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
      return NextResponse.json({ error: "Slug invalide" }, { status: 400 });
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
        { error: "Ce Clone IA est introuvable ou privé." },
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
        styleVector: JSON.parse(bot.styleVector),
        openingBook: JSON.parse(bot.openingBook),
        personaConfig: JSON.parse(bot.personaConfig),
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
          styleComparison: JSON.parse(c.styleComparison || "{}"),
          createdAt: c.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error("[GET /api/bots/[slug]] Error:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement du défi" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`challenge_post:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Trop de requêtes. Veuillez patienter quelques secondes." },
        { status: 429 }
      );
    }

    const { slug: rawSlug } = await params;
    const slug = rawSlug?.trim();
    if (!slug || slug.length > 64) {
      return NextResponse.json({ error: "Slug invalide" }, { status: 400 });
    }

    const bot = await prisma.botProfile.findUnique({
      where: { slug },
      select: { id: true, isPublic: true },
    });

    if (!bot || !bot.isPublic) {
      return NextResponse.json({ error: "Clone introuvable" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = submitChallengeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Données de défi invalides" },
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
        { error: "Le PGN de la partie est invalide." },
        { status: 400 }
      );
    }

    const history = verifier.history();
    if (history.length < 4) {
      return NextResponse.json(
        { error: "La partie doit comporter au moins 2 coups complets pour être homologuée." },
        { status: 400 }
      );
    }

    // Server-side verification of game outcome consistency
    if (verifier.isCheckmate()) {
      const matedColor = verifier.turn(); // "w" | "b"
      const expectedResult = matedColor === challengerColor ? "loss" : "win";
      if (result !== expectedResult) {
        return NextResponse.json(
          { error: "Le résultat déclaré ne correspond pas au mat final du PGN." },
          { status: 400 }
        );
      }
    } else if (verifier.isDraw()) {
      if (result !== "draw") {
        return NextResponse.json(
          { error: "Le PGN se termine par une nulle, résultat incohérent." },
          { status: 400 }
        );
      }
    } else if (result === "win") {
      // Non-mate win (e.g. clock flag): require at least 8 plies and non-losing board evaluation
      if (history.length < 8) {
        return NextResponse.json(
          { error: "Une victoire hors échec et mat nécessite au moins 4 coups complets." },
          { status: 400 }
        );
      }
      const whiteEvalCp = evaluateBoardWhiteCp(verifier);
      const challengerEvalCp =
        challengerColor === "w" ? whiteEvalCp : -whiteEvalCp;
      if (challengerEvalCp < -400) {
        return NextResponse.json(
          { error: "Position finale perdante incompatible avec une déclaration de victoire." },
          { status: 400 }
        );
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
      { error: "Impossible d'enregistrer le défi" },
      { status: 500 }
    );
  }
}
