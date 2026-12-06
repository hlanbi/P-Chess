export type PlayerColor = "w" | "b";
export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";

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
