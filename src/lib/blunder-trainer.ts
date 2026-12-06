import { Chess, type Square } from "chess.js";
import {
  analyzeSingleMoveTelemetry,
  resolveMoveComparison,
} from "./chess-engine";
import type {
  MoveClassification,
  MoveTelemetry,
  PlayerColor,
} from "../types/chess";

export interface BlunderPuzzle {
  id: string;
  gameId: string;
  gameIndexLabel: string;
  openingName: string;
  ply: number;
  moveNumber: number;
  playerColor: PlayerColor;
  fenBefore: string;
  playedSan: string;
  playedFrom: Square;
  playedTo: Square;
  cpLoss: number;
  classification: MoveClassification;
  bestSan: string;
  bestFrom: Square;
  bestTo: Square;
  isFallbackSample?: boolean;
}

export interface GameSourceForPuzzles {
  id: string;
  openingName: string | null;
  playerColor: PlayerColor;
  moveMetrics: MoveTelemetry[];
}

const FALLBACK_SAMPLE_PUZZLES: BlunderPuzzle[] = [
  {
    id: "sample-1",
    gameId: "sample",
    gameIndexLabel: "Exemple #1",
    openingName: "Défense des Deux Cavaliers",
    ply: 11,
    moveNumber: 6,
    playerColor: "w",
    fenBefore:
      "r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6",
    playedSan: "Bxd5",
    playedFrom: "c4",
    playedTo: "d5",
    cpLoss: 145,
    classification: "mistake",
    bestSan: "Nxf7",
    bestFrom: "g5",
    bestTo: "f7",
    isFallbackSample: true,
  },
  {
    id: "sample-2",
    gameId: "sample",
    gameIndexLabel: "Exemple #2",
    openingName: "Partie Italienne",
    ply: 9,
    moveNumber: 5,
    playerColor: "w",
    fenBefore:
      "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    playedSan: "Ng5",
    playedFrom: "f3",
    playedTo: "g5",
    cpLoss: 95,
    classification: "inaccuracy",
    bestSan: "c3",
    bestFrom: "c2",
    bestTo: "c3",
    isFallbackSample: true,
  },
];

/**
 * Scans the user's stored games and extracts interactive puzzles from every move
 * where the player committed a blunder, mistake, or significant inaccuracy.
 */
export function extractBlunderPuzzlesFromGames(
  games: GameSourceForPuzzles[]
): BlunderPuzzle[] {
  const puzzles: BlunderPuzzle[] = [];

  games.forEach((game, idx) => {
    const gameNumber = games.length - idx;
    const pColor: PlayerColor = game.playerColor === "b" ? "b" : "w";
    const metrics = game.moveMetrics ?? [];

    for (const m of metrics) {
      if (m.color !== pColor) continue;
      if (
        m.classification !== "blunder" &&
        m.classification !== "mistake" &&
        m.classification !== "inaccuracy"
      ) {
        continue;
      }
      if (m.cpLoss < 40) continue;

      const comp = resolveMoveComparison(m);
      if (!comp || !comp.isSuboptimal) continue;

      puzzles.push({
        id: `${game.id}_ply_${m.ply}`,
        gameId: game.id,
        gameIndexLabel: `Partie #${gameNumber}`,
        openingName: game.openingName || "Partie d'échecs",
        ply: m.ply,
        moveNumber: m.moveNumber,
        playerColor: pColor,
        fenBefore: m.fenBefore,
        playedSan: m.san,
        playedFrom: comp.playedFrom,
        playedTo: comp.playedTo,
        cpLoss: m.cpLoss,
        classification: m.classification,
        bestSan: comp.bestSan,
        bestFrom: comp.bestFrom,
        bestTo: comp.bestTo,
      });
    }
  });

  // Sort by highest centipawn loss first (most critical blunders first)
  puzzles.sort((a, b) => b.cpLoss - a.cpLoss);

  if (puzzles.length === 0) {
    return FALLBACK_SAMPLE_PUZZLES;
  }

  return puzzles;
}

export interface PuzzleAttemptResult {
  validMove: boolean;
  correct: boolean;
  repeatedHistoricalBlunder: boolean;
  attemptedSan: string | null;
  fenAfterAttempt: string;
  feedback: string;
}

/**
 * Verifies a user's move attempt on a BlunderPuzzle.
 */
export function verifyPuzzleAttempt(
  puzzle: BlunderPuzzle,
  from: Square,
  to: Square,
  piece?: string
): PuzzleAttemptResult {
  const chess = new Chess(puzzle.fenBefore);
  const promoChar = piece?.[1]?.toLowerCase();
  const promotion: "q" | "r" | "n" | "b" =
    promoChar === "r" || promoChar === "n" || promoChar === "b"
      ? promoChar
      : "q";
  let moveObj: ReturnType<typeof chess.move> | null = null;
  try {
    moveObj = chess.move({ from, to, promotion });
  } catch {
    return {
      validMove: false,
      correct: false,
      repeatedHistoricalBlunder: false,
      attemptedSan: null,
      fenAfterAttempt: puzzle.fenBefore,
      feedback: "Coup illégal.",
    };
  }

  if (!moveObj) {
    return {
      validMove: false,
      correct: false,
      repeatedHistoricalBlunder: false,
      attemptedSan: null,
      fenAfterAttempt: puzzle.fenBefore,
      feedback: "Coup illégal.",
    };
  }

  const attemptedSan = moveObj.san;
  const fenAfterAttempt = chess.fen();

  if (attemptedSan === puzzle.bestSan) {
    return {
      validMove: true,
      correct: true,
      repeatedHistoricalBlunder: false,
      attemptedSan,
      fenAfterAttempt,
      feedback: `Excellent ! ${attemptedSan} était le meilleur coup moteur (au lieu de ${puzzle.playedSan} qui perdait ${puzzle.cpLoss} cp).`,
    };
  }

  if (attemptedSan === puzzle.playedSan) {
    return {
      validMove: true,
      correct: false,
      repeatedHistoricalBlunder: true,
      attemptedSan,
      fenAfterAttempt: puzzle.fenBefore,
      feedback: `Attention : ${attemptedSan} est exactement l'erreur que tu avais jouée dans cette partie (-${puzzle.cpLoss} cp) ! Cherche un meilleur coup.`,
    };
  }

  // Check if the attempted move is an equally strong top alternative (cpLoss <= 15)
  const evalCheck = analyzeSingleMoveTelemetry(
    puzzle.fenBefore,
    attemptedSan,
    1000,
    puzzle.ply,
    1
  );
  if (evalCheck && evalCheck.cpLoss <= 15) {
    return {
      validMove: true,
      correct: true,
      repeatedHistoricalBlunder: false,
      attemptedSan,
      fenAfterAttempt,
      feedback: `Très bien vu ! ${attemptedSan} est une excellente alternative validée par le moteur (tout comme ${puzzle.bestSan}).`,
    };
  }

  return {
    validMove: true,
    correct: false,
    repeatedHistoricalBlunder: false,
    attemptedSan,
    fenAfterAttempt: puzzle.fenBefore,
    feedback: `${attemptedSan} n'est pas le coup optimal ici. Essaie encore ou utilise un indice !`,
  };
}
