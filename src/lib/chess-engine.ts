import { Chess, type Move, type Square } from "chess.js";
import { detectOpening, OPENING_BOOK } from "./openings";
import type {
  GameSummaryStats,
  MoveClassification,
  MoveTelemetry,
  PlayerColor,
} from "../types/chess";

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-Square Tables (from White's perspective, index 0 = a8, index 63 = h1)
const PAWN_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 25, 25, 10,  5,  5,
   0,  0,  0, 22, 22,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const KNIGHT_PST = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];

const BISHOP_PST = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];

const ROOK_PST = [
    0,  0,  0,  0,  0,  0,  0,  0,
    5, 10, 10, 10, 10, 10, 10,  5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
   -5,  0,  0,  0,  0,  0,  0, -5,
    0,  0,  0,  5,  5,  0,  0,  0,
];

const QUEEN_PST = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  5,  5,  5,  0, -5,
    0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20,
];

const KING_MID_PST = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20,
];

const KING_END_PST = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50,
];

function getPstBonus(
  pieceType: string,
  color: PlayerColor,
  row: number,
  col: number,
  isEndgame: boolean
): number {
  const index = color === "w" ? row * 8 + col : (7 - row) * 8 + col;
  switch (pieceType) {
    case "p":
      return PAWN_PST[index];
    case "n":
      return KNIGHT_PST[index];
    case "b":
      return BISHOP_PST[index];
    case "r":
      return ROOK_PST[index];
    case "q":
      return QUEEN_PST[index];
    case "k":
      return isEndgame ? KING_END_PST[index] : KING_MID_PST[index];
    default:
      return 0;
  }
}

/**
 * Ultra-fast static board evaluation in centipawns from White's perspective.
 */
export function evaluateBoardWhiteCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === "w" ? -9999 : 9999;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  const whitePawnFiles = [0, 0, 0, 0, 0, 0, 0, 0];
  const blackPawnFiles = [0, 0, 0, 0, 0, 0, 0, 0];

  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let c = 0; c < 8; c++) {
      const cell = row[c];
      if (!cell) continue;
      if (cell.type !== "k") {
        if (cell.color === "w") whiteMaterial += PIECE_VALUES[cell.type];
        else blackMaterial += PIECE_VALUES[cell.type];
      }
      if (cell.type === "b") {
        if (cell.color === "w") whiteBishops++;
        else blackBishops++;
      }
      if (cell.type === "p") {
        if (cell.color === "w") whitePawnFiles[c]++;
        else blackPawnFiles[c]++;
      }
    }
  }

  const isEndgame = whiteMaterial + blackMaterial <= 2600;
  let score = whiteMaterial - blackMaterial;

  if (whiteBishops >= 2) score += 30;
  if (blackBishops >= 2) score -= 30;

  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let c = 0; c < 8; c++) {
      const cell = row[c];
      if (!cell) continue;
      const bonus = getPstBonus(cell.type, cell.color, r, c, isEndgame);
      if (cell.color === "w") score += bonus;
      else score -= bonus;
    }
  }

  for (let f = 0; f < 8; f++) {
    if (whitePawnFiles[f] > 1) score -= (whitePawnFiles[f] - 1) * 16;
    if (blackPawnFiles[f] > 1) score += (blackPawnFiles[f] - 1) * 16;

    const wLeft = f > 0 ? whitePawnFiles[f - 1] : 0;
    const wRight = f < 7 ? whitePawnFiles[f + 1] : 0;
    if (whitePawnFiles[f] > 0 && wLeft === 0 && wRight === 0) score -= 12;

    const bLeft = f > 0 ? blackPawnFiles[f - 1] : 0;
    const bRight = f < 7 ? blackPawnFiles[f + 1] : 0;
    if (blackPawnFiles[f] > 0 && bLeft === 0 && bRight === 0) score += 12;
  }

  score += chess.turn() === "w" ? 10 : -10;
  return Math.max(-9999, Math.min(9999, Math.round(score)));
}

const CENTRAL_SQUARES = new Set([
  "d4",
  "e4",
  "d5",
  "e5",
  "c4",
  "f4",
  "c5",
  "f5",
]);
const DEV_SQUARES = new Set([
  "c3",
  "d3",
  "e3",
  "f3",
  "c4",
  "d4",
  "e4",
  "f4",
  "c5",
  "d5",
  "e5",
  "f5",
  "c6",
  "d6",
  "e6",
  "f6",
  "b2",
  "g2",
  "b7",
  "g7",
]);

function scoreMoveOrder(move: Move): number {
  let score = 0;
  if (move.captured) {
    const victim = PIECE_VALUES[move.captured] ?? 100;
    const attacker = PIECE_VALUES[move.piece] ?? 100;
    score += 1000 + victim * 10 - attacker;
  }
  if (move.promotion) {
    score += 900;
  }
  if (move.san.includes("+")) {
    score += 250;
  }
  if (move.san === "O-O" || move.san === "O-O-O") {
    score += 180;
  } else if (move.piece === "p" && CENTRAL_SQUARES.has(move.to)) {
    score += 95;
  } else if (
    (move.piece === "n" || move.piece === "b") &&
    DEV_SQUARES.has(move.to)
  ) {
    score += 80;
  } else if (move.piece === "p" && (move.to[0] === "c" || move.to[0] === "d" || move.to[0] === "e" || move.to[0] === "f")) {
    score += 45;
  } else if (move.piece === "q" && DEV_SQUARES.has(move.to)) {
    score += 35;
  } else if (move.piece === "p" && (move.to === "g3" || move.to === "b3" || move.to === "g6" || move.to === "b6")) {
    score += 40;
  }
  return score;
}

/**
 * Recursive Quiescence Search on captures and promotions (MVV-LVA + Delta Pruning).
 * Prevents the tactical horizon effect (e.g. Qxp on a defended pawn appearing profitable).
 */
function quiescenceSearch(
  chess: Chess,
  alpha: number,
  beta: number,
  maximizingWhite: boolean,
  qDepth: number
): number {
  const standPat = evaluateBoardWhiteCp(chess);
  if (qDepth <= 0 || chess.isGameOver()) return standPat;

  const DELTA_MARGIN = 220;

  if (maximizingWhite) {
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;

    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.captured || m.promotion)
      .sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a))
      .slice(0, 6);

    for (const move of captures) {
      const gain =
        (move.captured ? PIECE_VALUES[move.captured] ?? 100 : 0) +
        (move.promotion ? 800 : 0);
      if (standPat + gain + DELTA_MARGIN < alpha) continue;

      chess.move(move);
      const score = quiescenceSearch(chess, alpha, beta, false, qDepth - 1);
      chess.undo();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  } else {
    if (standPat <= alpha) return alpha;
    if (beta > standPat) beta = standPat;

    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.captured || m.promotion)
      .sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a))
      .slice(0, 6);

    for (const move of captures) {
      const gain =
        (move.captured ? PIECE_VALUES[move.captured] ?? 100 : 0) +
        (move.promotion ? 800 : 0);
      if (standPat - gain - DELTA_MARGIN > beta) continue;

      chess.move(move);
      const score = quiescenceSearch(chess, alpha, beta, true, qDepth - 1);
      chess.undo();
      if (score <= alpha) return alpha;
      if (score < beta) beta = score;
    }
    return beta;
  }
}

function alphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizingWhite: boolean
): number {
  if (depth <= 0 || chess.isGameOver()) {
    return quiescenceSearch(chess, alpha, beta, maximizingWhite, 2);
  }

  const moves = chess
    .moves({ verbose: true })
    .sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a))
    .slice(0, 14); // Beam pruning on deep plies for <15ms execution

  if (maximizingWhite) {
    let value = -Infinity;
    for (const move of moves) {
      chess.move(move);
      value = Math.max(
        value,
        alphaBeta(chess, depth - 1, alpha, beta, false)
      );
      chess.undo();
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return value;
  } else {
    let value = Infinity;
    for (const move of moves) {
      chess.move(move);
      value = Math.min(
        value,
        alphaBeta(chess, depth - 1, alpha, beta, true)
      );
      chess.undo();
      beta = Math.min(beta, value);
      if (beta <= alpha) break;
    }
    return value;
  }
}

export interface CandidateMoveAnalysis {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  piece: string;
  evalWhiteCp: number;
  evalActiveCp: number;
  cpLoss: number;
  isCapture: boolean;
  isCheck: boolean;
  isTrade: boolean;
  isAggressivePush: boolean;
  isCastle: boolean;
  castleSide: "kingside" | "queenside" | null;
  isQueenTrade: boolean;
  isFianchetto: boolean;
  isWingPawnPush: boolean;
  pieceDestKey: string;
  isQuiet: boolean;
}

export function buildPieceDestKey(move: Pick<Move, "san" | "piece" | "to">): string {
  if (move.san === "O-O" || move.san === "O-O-O") return move.san;
  return `${move.piece.toUpperCase()}${move.to}`;
}

export function isMoveFianchetto(move: Pick<Move, "piece" | "to">, color: PlayerColor): boolean {
  if (color === "w") {
    return (
      (move.piece === "p" && (move.to === "g3" || move.to === "b3")) ||
      (move.piece === "b" && (move.to === "g2" || move.to === "b2"))
    );
  }
  return (
    (move.piece === "p" && (move.to === "g6" || move.to === "b6")) ||
    (move.piece === "b" && (move.to === "g7" || move.to === "b7"))
  );
}

export function isMoveAggressivePush(move: Move, activeColor: PlayerColor): boolean {
  const destFile = move.to[0];
  const destRank = parseInt(move.to[1], 10);
  const startRank = parseInt(move.from[1], 10);
  const advancing =
    activeColor === "w" ? destRank > startRank : destRank < startRank;
  const inEnemyHalf = activeColor === "w" ? destRank >= 5 : destRank <= 4;

  if (move.san.includes("+") || move.san.includes("#")) return true;
  if (move.captured && advancing) return true;
  if (move.piece === "p" && inEnemyHalf) return true;
  // Kingside / gambit pawn thrusts (f4/g4/h4 for White, f5/g5/h5 for Black)
  if (
    move.piece === "p" &&
    (destFile === "f" || destFile === "g" || destFile === "h") &&
    ((activeColor === "w" && destRank >= 4) ||
      (activeColor === "b" && destRank <= 5))
  ) {
    return true;
  }
  // Bishop targeting f7 / f2 battery squares
  if (
    move.piece === "b" &&
    ((activeColor === "w" && move.to === "c4") ||
      (activeColor === "b" && move.to === "c5"))
  ) {
    return true;
  }
  if (advancing && inEnemyHalf && (move.piece === "n" || move.piece === "b" || move.piece === "q")) {
    return true;
  }
  return false;
}

export function isMoveEqualTrade(chessAfterMove: Chess, move: Move): boolean {
  if (!move.captured) return false;
  const capturedVal = PIECE_VALUES[move.captured] ?? 100;
  const attackerVal = PIECE_VALUES[move.piece] ?? 100;
  if (Math.abs(capturedVal - attackerVal) <= 30) return true;
  // Fast check if target square is attacked by opponent
  return chessAfterMove.isAttacked(move.to as Square, chessAfterMove.turn());
}

/**
 * Multi-PV analysis: Evaluates root moves and returns the top candidates
 * sorted from best to worst for the side to move, along with behavioral style tags.
 */
export function analyzeMultiPV(
  fen: string,
  searchDepth: number = 2,
  maxCandidates: number = 8
): CandidateMoveAnalysis[] {
  const chess = new Chess(fen);
  const activeColor = chess.turn() as PlayerColor;
  const legalMoves = chess
    .moves({ verbose: true })
    .sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

  if (legalMoves.length === 0) return [];

  const targetDepth = Math.max(0, searchDepth - 1);
  // For deep search (>=2), evaluate the top 20 chess-ordered moves uniformly at the SAME depth
  // so no board-order asymmetry (a3/b3 vs Nf3/e4) can distort candidate rankings.
  const movesToSearch =
    targetDepth > 0 && legalMoves.length > 20
      ? legalMoves.slice(0, 20)
      : legalMoves;

  const evaluated: CandidateMoveAnalysis[] = [];

  for (let i = 0; i < movesToSearch.length; i++) {
    const move = movesToSearch[i];
    chess.move(move);
    const isCheck = chess.inCheck();
    const isTrade = isMoveEqualTrade(chess, move);

    const evalWhiteCp = alphaBeta(
      chess,
      targetDepth,
      -10000,
      10000,
      chess.turn() === "w"
    );
    chess.undo();

    const evalActiveCp = activeColor === "w" ? evalWhiteCp : -evalWhiteCp;
    const isCapture = Boolean(move.captured);
    const isAggressivePush = isMoveAggressivePush(move, activeColor);
    const castleSide =
      move.san === "O-O"
        ? "kingside"
        : move.san === "O-O-O"
          ? "queenside"
          : null;
    const isCastle = castleSide !== null;
    const isQueenTrade = move.piece === "q" && move.captured === "q";
    const isFianchetto = isMoveFianchetto(move, activeColor);
    const isWingPawnPush =
      move.piece === "p" &&
      (move.to[0] === "a" ||
        move.to[0] === "b" ||
        move.to[0] === "g" ||
        move.to[0] === "h");
    const pieceDestKey = buildPieceDestKey(move);

    evaluated.push({
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ""}`,
      from: move.from,
      to: move.to,
      piece: move.piece,
      evalWhiteCp,
      evalActiveCp,
      cpLoss: 0,
      isCapture,
      isCheck,
      isTrade,
      isAggressivePush,
      isCastle,
      castleSide,
      isQueenTrade,
      isFianchetto,
      isWingPawnPush,
      pieceDestKey,
      isQuiet: !isCapture && !isCheck && !isAggressivePush,
    });
  }

  evaluated.sort((a, b) => b.evalActiveCp - a.evalActiveCp);
  const bestEval = evaluated[0].evalActiveCp;

  for (const item of evaluated) {
    item.cpLoss = Math.max(0, bestEval - item.evalActiveCp);
  }

  return evaluated.slice(0, maxCandidates);
}

export function classifyMoveByCpLoss(
  cpLoss: number,
  ply: number
): MoveClassification {
  if (ply <= 8 && cpLoss <= 25) return "book";
  if (cpLoss <= 15) return "best";
  if (cpLoss <= 45) return "good";
  if (cpLoss <= 100) return "inaccuracy";
  if (cpLoss <= 220) return "mistake";
  return "blunder";
}

/**
 * Selects a move for the standard AI opponent (Levels 1 to 5).
 */
export function selectAiMove(
  fen: string,
  level: number = 3,
  moveHistorySan: string[] = []
): CandidateMoveAnalysis | null {
  if (level >= 3 && moveHistorySan.length < 10) {
    const matchingBookMoves: string[] = [];
    for (const entry of OPENING_BOOK) {
      if (entry.moves.length > moveHistorySan.length) {
        let prefixMatch = true;
        for (let i = 0; i < moveHistorySan.length; i++) {
          if (entry.moves[i] !== moveHistorySan[i]) {
            prefixMatch = false;
            break;
          }
        }
        if (prefixMatch) {
          matchingBookMoves.push(entry.moves[moveHistorySan.length]);
        }
      }
    }

    if (matchingBookMoves.length > 0) {
      const chosenSan =
        matchingBookMoves[Math.floor(Math.random() * matchingBookMoves.length)];
      const candidates = analyzeMultiPV(fen, 1, 20);
      const bookCandidate = candidates.find((c) => c.san === chosenSan);
      if (bookCandidate) return bookCandidate;
    }
  }

  const depthByLevel: Record<number, number> = {
    1: 1,
    2: 1,
    3: 2,
    4: 2,
    5: 2,
  };
  const depth = depthByLevel[level] ?? 2;
  const candidates = analyzeMultiPV(fen, depth, 10);
  if (candidates.length === 0) return null;

  if (level >= 5) {
    return candidates[0];
  }

  const temperatureByLevel: Record<number, number> = {
    1: 180,
    2: 110,
    3: 55,
    4: 25,
  };
  const temp = temperatureByLevel[level] ?? 50;

  const weights = candidates.map((c) => Math.exp(-c.cpLoss / temp));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  let r = Math.random() * totalWeight;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[0];
}

/**
 * Analyzes a single move played by a user and produces its MoveTelemetry record.
 * Defaults to searchDepth = 1 so live telemetry runs in <5ms without blocking UI.
 */
export function analyzeSingleMoveTelemetry(
  fenBefore: string,
  sanPlayed: string,
  timeSpentMs: number,
  ply: number,
  searchDepth: number = 1
): MoveTelemetry | null {
  const chess = new Chess(fenBefore);
  const color = chess.turn() as PlayerColor;
  const evalBeforeWhiteCp = evaluateBoardWhiteCp(chess);

  const candidates = analyzeMultiPV(fenBefore, searchDepth, 35);
  const moveObj = chess.move(sanPlayed);
  if (!moveObj) return null;

  const fenAfter = chess.fen();
  const matched = candidates.find((c) => c.san === moveObj.san);
  const evalAfterWhiteCp = matched
    ? matched.evalWhiteCp
    : evaluateBoardWhiteCp(chess);
  const cpLoss = matched
    ? matched.cpLoss
    : Math.max(
        0,
        (color === "w" ? evalBeforeWhiteCp : -evalBeforeWhiteCp) -
          (color === "w" ? evalAfterWhiteCp : -evalAfterWhiteCp)
      );

  const classification = classifyMoveByCpLoss(cpLoss, ply);
  const isCapture = Boolean(moveObj.captured);
  const isCheck = chess.inCheck();
  const isTrade = isMoveEqualTrade(chess, moveObj);
  const isAggressivePush = isMoveAggressivePush(moveObj, color);

  const bestCandidate = candidates[0];

  return {
    ply,
    moveNumber: Math.ceil(ply / 2),
    color,
    san: moveObj.san,
    uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ""}`,
    fenBefore,
    fenAfter,
    timeSpentMs: Math.max(100, Math.min(300_000, Math.round(timeSpentMs))),
    evalBeforeCp: evalBeforeWhiteCp,
    evalAfterCp: evalAfterWhiteCp,
    cpLoss: Math.round(cpLoss),
    classification,
    isCapture,
    isCheck,
    isTrade,
    isAggressivePush,
    bestMoveSan: bestCandidate?.san ?? moveObj.san,
    bestMoveUci:
      bestCandidate?.uci ??
      `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ""}`,
  };
}

/**
 * Aggregates player MoveTelemetry items into GameSummaryStats.
 */
export function computeGameSummaryStats(
  allMovesTelemetry: MoveTelemetry[],
  playerColor: PlayerColor,
  movesSan: string[]
): GameSummaryStats {
  const playerMoves = allMovesTelemetry.filter((m) => m.color === playerColor);
  const opening = detectOpening(movesSan);

  if (playerMoves.length === 0) {
    return {
      acpl: 0,
      accuracyPercent: 80,
      aggressionScore: 50,
      solidityScore: 50,
      complexityScore: 50,
      speedScore: 50,
      blundersCount: 0,
      mistakesCount: 0,
      inaccuraciesCount: 0,
      avgMoveTimeMs: 3000,
      openingName: opening.name,
    };
  }

  const totalCpLoss = playerMoves.reduce((sum, m) => sum + m.cpLoss, 0);
  const acpl = Math.round(totalCpLoss / playerMoves.length);
  const accuracyPercent = Math.max(
    15,
    Math.min(99, Math.round(100 * Math.exp(-acpl / 140)))
  );

  const aggressiveMoves = playerMoves.filter(
    (m) => m.isAggressivePush || m.isCheck || m.isCapture
  ).length;
  const tradeMoves = playerMoves.filter((m) => m.isTrade).length;
  const blundersCount = playerMoves.filter(
    (m) => m.classification === "blunder"
  ).length;
  const mistakesCount = playerMoves.filter(
    (m) => m.classification === "mistake"
  ).length;
  const inaccuraciesCount = playerMoves.filter(
    (m) => m.classification === "inaccuracy"
  ).length;

  const aggressionRatio = aggressiveMoves / playerMoves.length;
  const aggressionScore = Math.max(
    10,
    Math.min(98, Math.round(25 + aggressionRatio * 145))
  );

  const errorRatio =
    (blundersCount * 2 + mistakesCount + inaccuraciesCount * 0.5) /
    playerMoves.length;
  const solidityScore = Math.max(
    15,
    Math.min(96, Math.round(88 - errorRatio * 75 - aggressionRatio * 15))
  );

  const tradeRatio = tradeMoves / playerMoves.length;
  const complexityScore = Math.max(
    15,
    Math.min(96, Math.round(55 + (aggressionRatio - tradeRatio) * 85))
  );

  const avgMoveTimeMs = Math.round(
    playerMoves.reduce((s, m) => s + m.timeSpentMs, 0) / playerMoves.length
  );
  const speedScore = Math.max(
    15,
    Math.min(98, Math.round(100 - Math.min(80, avgMoveTimeMs / 180)))
  );

  return {
    acpl,
    accuracyPercent,
    aggressionScore,
    solidityScore,
    complexityScore,
    speedScore,
    blundersCount,
    mistakesCount,
    inaccuraciesCount,
    avgMoveTimeMs,
    openingName: opening.name,
  };
}

export interface MoveComparisonInfo {
  playedFrom: Square;
  playedTo: Square;
  bestSan: string;
  bestFrom: Square;
  bestTo: Square;
  isSuboptimal: boolean;
}

export function resolveMoveComparison(
  move: MoveTelemetry
): MoveComparisonInfo | null {
  if (!move.uci || move.uci.length < 4) return null;
  const playedFrom = move.uci.slice(0, 2) as Square;
  const playedTo = move.uci.slice(2, 4) as Square;

  let bestSan = move.bestMoveSan;
  let bestUci = move.bestMoveUci;

  if (!bestSan || !bestUci || bestUci.length < 4) {
    const candidates = analyzeMultiPV(move.fenBefore, 1, 5);
    if (candidates.length > 0) {
      bestSan = candidates[0].san;
      bestUci = candidates[0].uci;
    } else {
      bestSan = move.san;
      bestUci = move.uci;
    }
  }

  const bestFrom = bestUci.slice(0, 2) as Square;
  const bestTo = bestUci.slice(2, 4) as Square;
  const isSuboptimal =
    bestSan !== move.san &&
    (move.classification === "inaccuracy" ||
      move.classification === "mistake" ||
      move.classification === "blunder");

  return {
    playedFrom,
    playedTo,
    bestSan,
    bestFrom,
    bestTo,
    isSuboptimal,
  };
}
