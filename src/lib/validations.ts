import { z } from "zod";

const SAFE_USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,24}$/;

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(32, "Display name cannot exceed 32 characters")
    .regex(
      /^[a-zA-Z0-9À-ÿ _-]+$/,
      "Only letters, numbers, spaces, hyphens, and underscores are allowed"
    ),
  username: z
    .string()
    .trim()
    .regex(
      SAFE_USERNAME_REGEX,
      "Username must be 3 to 24 characters (letters, numbers, _ or -)"
    )
    .optional(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long")
    .optional(),
  currentPassword: z
    .string()
    .min(1, "Current password is required")
    .max(128)
    .optional(),
});

export const updateBotVisibilitySchema = z.object({
  isPublic: z.boolean(),
});

export const loginActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("login"),
    username: z
      .string()
      .trim()
      .regex(SAFE_USERNAME_REGEX, "Invalid username"),
    password: z.string().min(1, "Password is required").max(128),
  }),
  z.object({
    action: z.literal("reset_guest"),
  }),
]);

export const moveTelemetrySchema = z.object({
  ply: z.number().int().min(1).max(600),
  moveNumber: z.number().int().min(1).max(300),
  color: z.enum(["w", "b"]),
  san: z.string().min(1).max(16),
  uci: z.string().min(4).max(8),
  fenBefore: z.string().min(10).max(120),
  fenAfter: z.string().min(10).max(120),
  timeSpentMs: z.number().min(0).max(600_000),
  evalBeforeCp: z.number().min(-10000).max(10000),
  evalAfterCp: z.number().min(-10000).max(10000),
  cpLoss: z.number().min(0).max(20000),
  classification: z.enum([
    "book",
    "best",
    "good",
    "inaccuracy",
    "mistake",
    "blunder",
  ]),
  isCapture: z.boolean(),
  isCheck: z.boolean(),
  isTrade: z.boolean(),
  isAggressivePush: z.boolean(),
  bestMoveSan: z.string().min(1).max(16).optional(),
  bestMoveUci: z.string().min(4).max(8).optional(),
});

export const createGameSchema = z.object({
  pgn: z.string().trim().min(2, "Empty PGN").max(25_000, "PGN payload is too large"),
  playerColor: z.enum(["w", "b"]).default("w"),
  result: z.enum(["1-0", "0-1", "1/2-1/2", "*"]).default("*"),
  source: z
    .enum(["versus_ai", "pgn_import", "lichess_import", "chesscom_import"])
    .default("versus_ai"),
  aiLevel: z.number().int().min(1).max(5).optional(),
  moveMetrics: z.array(moveTelemetrySchema).max(400).optional(),
});

export const externalImportSchema = z.object({
  platform: z.enum(["lichess", "chesscom"]),
  username: z
    .string()
    .trim()
    .min(2, "Username must be at least 2 characters")
    .max(30, "Username cannot exceed 30 characters")
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      "Username may only contain letters, numbers, hyphens, and underscores"
    ),
  maxGames: z.number().int().min(1).max(150).default(60),
  perfType: z.enum(["all", "bullet", "blitz", "rapid", "classical"]).default("all"),
  autoSyncClone: z.boolean().default(true),
  replaceExisting: z.boolean().default(true),
});

export const submitChallengeSchema = z.object({
  challengerName: z
    .string()
    .trim()
    .min(2, "Nickname must be at least 2 characters")
    .max(28, "Nickname cannot exceed 28 characters")
    .regex(
      /^[a-zA-Z0-9À-ÿ _-]+$/,
      "Only letters, numbers, spaces, hyphens, and underscores are allowed"
    ),
  challengerColor: z.enum(["w", "b"]),
  result: z.enum(["win", "loss", "draw"]),
  pgn: z.string().trim().min(2, "PGN is required").max(25_000, "PGN payload is too large"),
  challengerStyle: z
    .object({
      aggression: z.number().min(0).max(100),
      solidity: z.number().min(0).max(100),
      precision: z.number().min(0).max(100),
      complexity: z.number().min(0).max(100),
      speed: z.number().min(0).max(100),
    })
    .optional(),
});

export const importedCloneDnaSchema = z.object({
  schemaVersion: z.string().max(16).optional(),
  botName: z.string().trim().min(2).max(64),
  slug: z.string().trim().min(2).max(64),
  archetype: z.string().trim().min(2).max(80).optional(),
  estimatedElo: z.number().int().min(400).max(3200),
  styleVector: z.object({
    aggression: z.number().min(0).max(100),
    solidity: z.number().min(0).max(100),
    precision: z.number().min(0).max(100),
    complexity: z.number().min(0).max(100),
    speed: z.number().min(0).max(100),
    acpl: z.number().min(0).max(2000).default(45),
    blunderRate: z.number().min(0).max(1).default(0.05),
    inaccuracyRate: z.number().min(0).max(1).default(0.1),
    bestPhase: z.enum(["opening", "middlegame", "endgame"]).default("middlegame"),
    behavioralDna: z
      .object({
        whiteGamesCount: z.number().int().min(0).max(10000),
        blackGamesCount: z.number().int().min(0).max(10000),
        openingSetup: z.object({
          w: z.record(z.string().max(16), z.number().min(0).max(1)),
          b: z.record(z.string().max(16), z.number().min(0).max(1)),
        }),
        whiteFirstMoves: z
          .array(
            z.object({
              san: z.string().max(16),
              pct: z.number().min(0).max(100),
              count: z.number().int().min(0).max(10000),
            })
          )
          .max(10)
          .default([]),
        blackVsE4: z
          .array(
            z.object({
              san: z.string().max(16),
              pct: z.number().min(0).max(100),
              count: z.number().int().min(0).max(10000),
            })
          )
          .max(10)
          .default([]),
        blackVsD4: z
          .array(
            z.object({
              san: z.string().max(16),
              pct: z.number().min(0).max(100),
              count: z.number().int().min(0).max(10000),
            })
          )
          .max(10)
          .default([]),
        kingsideCastlePct: z.number().min(0).max(100),
        queensideCastlePct: z.number().min(0).max(100),
        fianchettoPct: z.number().min(0).max(100),
        queenTradePct: z.number().min(0).max(100),
        wingPawnPushPct: z.number().min(0).max(100),
        openingFidelityPct: z.number().min(0).max(100),
        styleFidelityPct: z.number().min(0).max(100),
        measuredElo: z.number().int().min(400).max(3500).optional(),
      })
      .optional(),
  }),
  personaConfig: z.object({
    archetypeId: z.string().max(64),
    archetypeTitle: z.string().max(80),
    archetypeSubtitle: z.string().max(160),
    badgeColor: z.string().max(32).default("emerald"),
    bio: z.string().max(600),
    traits: z.array(z.string().max(80)).max(12).default([]),
    favoriteOpenings: z
      .array(
        z.object({
          name: z.string().max(120),
          eco: z.string().max(16).optional(),
          color: z.enum(["w", "b"]),
          count: z.number().int().min(1).max(10000),
          winRate: z.number().min(0).max(100),
          firstMoves: z.string().max(120),
        })
      )
      .max(20)
      .default([]),
    quotes: z.object({
      greeting: z.array(z.string().max(240)).max(10).default(["Prêt pour le duel."]),
      inBook: z.array(z.string().max(240)).max(10).default(["Dans mon répertoire."]),
      aggressiveMove: z.array(z.string().max(240)).max(10).default(["Attaque directe !"]),
      solidMove: z.array(z.string().max(240)).max(10).default(["Consolidation."]),
      capture: z.array(z.string().max(240)).max(10).default(["Échange."]),
      check: z.array(z.string().max(240)).max(10).default(["Échec !"]),
      blunderPlayed: z.array(z.string().max(240)).max(10).default(["Imprécision..."]),
      opponentBlunder: z.array(z.string().max(240)).max(10).default(["Punition tactique !"]),
      victory: z.array(z.string().max(240)).max(10).default(["Victoire."]),
      defeat: z.array(z.string().max(240)).max(10).default(["Bien joué."]),
    }),
  }),
  openingBook: z
    .record(
      z.string().max(120),
      z.record(z.string().max(16), z.number().int().min(1).max(10000))
    )
    .default({}),
});
