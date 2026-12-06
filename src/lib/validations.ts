import { z } from "zod";

const SAFE_USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,24}$/;

export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Le nom d'affichage doit contenir au moins 2 caractères")
    .max(32, "Le nom d'affichage ne peut pas dépasser 32 caractères")
    .regex(
      /^[a-zA-Z0-9À-ÿ _-]+$/,
      "Caractères alphanumériques, espaces, tirets et underscores uniquement"
    ),
  username: z
    .string()
    .trim()
    .regex(
      SAFE_USERNAME_REGEX,
      "L'identifiant doit contenir entre 3 et 24 caractères (lettres, chiffres, _ ou -)"
    )
    .optional(),
  password: z
    .string()
    .min(8, "Le mot de passe doit contenir au moins 8 caractères")
    .max(128, "Mot de passe trop long")
    .optional(),
  currentPassword: z
    .string()
    .min(1, "Mot de passe actuel requis")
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
      .regex(SAFE_USERNAME_REGEX, "Identifiant invalide"),
    password: z.string().min(1, "Mot de passe requis").max(128),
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
  pgn: z.string().trim().min(2, "PGN vide").max(25_000, "PGN trop volumineux"),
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
    .min(2, "Le pseudo doit contenir au moins 2 caractères")
    .max(30, "Le pseudo ne peut pas dépasser 30 caractères")
    .regex(
      /^[a-zA-Z0-9_-]+$/,
      "Le pseudo ne peut contenir que des lettres, chiffres, tirets et underscores"
    ),
  maxGames: z.number().int().min(1).max(15).default(6),
  perfType: z.enum(["all", "bullet", "blitz", "rapid", "classical"]).default("all"),
  autoSyncClone: z.boolean().default(true),
});

export const submitChallengeSchema = z.object({
  challengerName: z
    .string()
    .trim()
    .min(2, "Le pseudo doit contenir au moins 2 caractères")
    .max(28, "Le pseudo ne peut pas dépasser 28 caractères")
    .regex(
      /^[a-zA-Z0-9À-ÿ _-]+$/,
      "Caractères alphanumériques, espaces, tirets et underscores uniquement"
    ),
  challengerColor: z.enum(["w", "b"]),
  result: z.enum(["win", "loss", "draw"]),
  pgn: z.string().trim().min(2, "PGN requis").max(25_000, "PGN trop volumineux"),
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
