export type PlayerColor = "w" | "b";
export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";

export interface OpeningMoveStat {
  san: string;
  pct: number;
  count: number;
}

export interface BehavioralDna {
  whiteGamesCount: number;
  blackGamesCount: number;
  /**
   * Per-color Opening Setup DNA (plies 1..20):
   * Maps piece-destination signature (e.g. "Bf4", "Nd2", "Pc3", "Pg6", "Bg7", "O-O")
   * to the fraction of games (0..1) where the player played it in the opening.
   */
  openingSetup: {
    w: Record<string, number>;
    b: Record<string, number>;
  };
  whiteFirstMoves: OpeningMoveStat[];
  blackVsE4: OpeningMoveStat[];
  blackVsD4: OpeningMoveStat[];
  /** Castling tendencies (0-100) */
  kingsideCastlePct: number;
  queensideCastlePct: number;
  /** Fianchetto tendency across games (0-100) */
  fianchettoPct: number;
  /** Early queen trade tendency by ply 30 (0-100) */
  queenTradePct: number;
  /** Wing pawn push tendency (a/b/g/h pawns in first 30 plies, 0-100) */
  wingPawnPushPct: number;
  /** Honest Leave-One-Out opening repertoire match rate (0-100) */
  openingFidelityPct: number;
  /** Overall behavioral confidence combining volume, color coverage, and LOO match (0-100) */
  styleFidelityPct: number;
  /** Real median ELO extracted from Chess.com / Lichess PGN headers when available */
  measuredElo?: number;
}

export interface StyleVector {
  /** 0-100: Preference for checks, captures, forward pawn pushes, king attacks */
  aggression: number;
  /** 0-100: King safety, pawn structure integrity, prophylactic play */
  solidity: number;
  /** 0-100: Tactical accuracy derived from Average Centipawn Loss (ACPL) */
  precision: number;
  /** 0-100: Tendency to keep tension/pieces on the board vs simplifying trades */
  complexity: number;
  /** 0-100: Tempo & average move speed */
  speed: number;
  /** Average Centipawn Loss across analyzed moves */
  acpl: number;
  /** Blunder probability (0-1) on any non-book move */
  blunderRate: number;
  /** Inaccuracy probability (0-1) on any non-book move */
  inaccuracyRate: number;
  /** Preferred phase strength: "opening" | "middlegame" | "endgame" */
  bestPhase: "opening" | "middlegame" | "endgame";
  /** Rich Clone Engine v2 behavioral fingerprint (optional for backwards compatibility) */
  behavioralDna?: BehavioralDna;
}

/**
 * Maps a normalized FEN (board + turn + castling, without move counters)
 * to a frequency map of SAN moves played by the user.
 */
export interface OpeningTrie {
  [normalizedFen: string]: {
    [sanMove: string]: number;
  };
}

export interface OpeningSummaryItem {
  name: string;
  eco?: string;
  color: PlayerColor;
  count: number;
  winRate: number;
  firstMoves: string;
}

export interface PersonaConfig {
  archetypeId: string;
  archetypeTitle: string;
  archetypeSubtitle: string;
  badgeColor: string;
  bio: string;
  traits: string[];
  favoriteOpenings: OpeningSummaryItem[];
  quotes: {
    greeting: string[];
    inBook: string[];
    aggressiveMove: string[];
    solidMove: string[];
    capture: string[];
    check: string[];
    blunderPlayed: string[];
    opponentBlunder: string[];
    victory: string[];
    defeat: string[];
  };
}

export type MoveClassification =
  | "book"
  | "best"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder";

export interface MoveTelemetry {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  timeSpentMs: number;
  evalBeforeCp: number;
  evalAfterCp: number;
  cpLoss: number;
  classification: MoveClassification;
  isCapture: boolean;
  isCheck: boolean;
  isTrade: boolean;
  isAggressivePush: boolean;
  bestMoveSan?: string;
  bestMoveUci?: string;
}

export interface GameSummaryStats {
  acpl: number;
  accuracyPercent: number;
  aggressionScore: number;
  solidityScore: number;
  complexityScore: number;
  speedScore: number;
  blundersCount: number;
  mistakesCount: number;
  inaccuraciesCount: number;
  avgMoveTimeMs: number;
  openingName: string;
  playerElo?: number;
}

export interface SessionUserDTO {
  id: string;
  username: string;
  displayName: string;
  isGuest: boolean;
  gamesCount: number;
  hasBotProfile: boolean;
  botSlug: string | null;
}
