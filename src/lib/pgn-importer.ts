import { Chess } from "chess.js";
import {
  analyzeSingleMoveTelemetry,
  isMoveAggressivePush,
  isMoveEqualTrade,
} from "./chess-engine";
import { detectOpening } from "./openings";
import type {
  GameResult,
  GameSummaryStats,
  MoveTelemetry,
  PlayerColor,
} from "../types/chess";

export interface ParsedImportGame {
  pgn: string;
  playerColor: PlayerColor;
  result: GameResult;
  moveMetrics: MoveTelemetry[];
  summaryStats?: GameSummaryStats;
  playerElo?: number;
  opponentName?: string;
}

/**
 * Splits a multi-game PGN string into individual PGN chunks (capped at maxGames).
 */
export function splitMultiPgn(rawText: string, maxGames: number = 80): string[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Split whenever a new [Event "..."] header appears after a previous game
  const chunks = trimmed
    .split(/(?=\[Event\s+")/g)
    .map((c) => c.trim())
    .filter(Boolean);

  if (chunks.length > 0) {
    return chunks.slice(0, maxGames);
  }
  return [trimmed];
}

function extractHeader(pgn: string, headerName: string): string | null {
  const regex = new RegExp(`\\[${headerName}\\s+"([^"]+)"\\]`, "i");
  const match = pgn.match(regex);
  return match ? match[1].trim() : null;
}

function extractClockMapMs(verifier: Chess): Map<string, number> {
  const map = new Map<string, number>();
  try {
    const comments = verifier.getComments();
    for (const item of comments) {
      const match = item.comment.match(
        /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/i
      );
      if (match) {
        const hours = parseInt(match[1], 10) || 0;
        const minutes = parseInt(match[2], 10) || 0;
        const seconds = parseFloat(match[3]) || 0;
        const totalMs = Math.round((hours * 3600 + minutes * 60 + seconds) * 1000);
        map.set(item.fen, totalMs);
      }
    }
  } catch {
    // Ignore comment parsing errors
  }
  return map;
}

function resolveCommonPgnMeta(
  pgnText: string,
  verifier: Chess,
  defaultColor: PlayerColor,
  targetUsername?: string
) {
  const whiteHeader = extractHeader(pgnText, "White") ?? "";
  const blackHeader = extractHeader(pgnText, "Black") ?? "";

  let playerColor: PlayerColor = defaultColor;
  if (targetUsername) {
    const whiteName = whiteHeader.toLowerCase();
    const blackName = blackHeader.toLowerCase();
    const target = targetUsername.trim().toLowerCase();
    if (blackName && blackName === target) {
      playerColor = "b";
    } else if (whiteName && whiteName === target) {
      playerColor = "w";
    }
  }

  const rawElo =
    playerColor === "w"
      ? extractHeader(pgnText, "WhiteElo")
      : extractHeader(pgnText, "BlackElo");
  const parsedElo = rawElo ? parseInt(rawElo, 10) : undefined;
  const playerElo =
    parsedElo && !Number.isNaN(parsedElo) && parsedElo >= 400 && parsedElo <= 3500
      ? parsedElo
      : undefined;

  const opponentName =
    playerColor === "w" ? blackHeader || undefined : whiteHeader || undefined;

  const rawResult = extractHeader(pgnText, "Result");
  let result: GameResult = "*";
  if (rawResult === "1-0" || rawResult === "0-1" || rawResult === "1/2-1/2") {
    result = rawResult;
  } else if (verifier.isCheckmate()) {
    result = verifier.turn() === "w" ? "0-1" : "1-0";
  } else if (verifier.isDraw()) {
    result = "1/2-1/2";
  }

  return { playerColor, playerElo, opponentName, result };
}

/**
 * Ultra-fast PGN parser (<2ms per game) for massive imports (up to 80 games).
 * Validates moves via chess.js, detects player color, extracts [%clk] thinking times,
 * and computes lightweight structural style stats WITHOUT running Multi-PV on every ply.
 * Feeds the massive OpeningTrie + OpeningSetupDNA + BehavioralDNA cleanly.
 */
export function parsePgnFast(
  pgnText: string,
  defaultColor: PlayerColor = "w",
  targetUsername?: string,
  defaultMoveTimeMs: number = 3200
): ParsedImportGame | null {
  const verifier = new Chess();
  try {
    verifier.loadPgn(pgnText);
  } catch {
    return null;
  }

  const history = verifier.history({ verbose: true });
  if (history.length < 4) return null;

  const { playerColor, playerElo, opponentName, result } = resolveCommonPgnMeta(
    pgnText,
    verifier,
    defaultColor,
    targetUsername
  );

  const clockMap = extractClockMapMs(verifier);
  const prevClockByColor: { w: number | null; b: number | null } = {
    w: null,
    b: null,
  };

  const replay = new Chess();
  let playerMoveCount = 0;
  let aggressiveCount = 0;
  let tradeCount = 0;
  let totalTimeMs = 0;
  let measuredClockMoves = 0;
  const movesSan: string[] = [];

  for (let i = 0; i < history.length; i++) {
    const move = history[i];
    movesSan.push(move.san);
    replay.move(move.san);
    const fenAfter = replay.fen();

    const currentClock = clockMap.get(fenAfter);
    let moveTimeMs: number | null = null;
    if (currentClock !== undefined) {
      const prevClock = prevClockByColor[move.color];
      if (prevClock !== null && prevClock >= currentClock) {
        moveTimeMs = Math.min(120_000, Math.max(250, prevClock - currentClock));
      }
      prevClockByColor[move.color] = currentClock;
    }

    if (move.color === playerColor) {
      playerMoveCount++;
      if (
        isMoveAggressivePush(move, playerColor) ||
        move.san.includes("+") ||
        move.san.includes("#") ||
        Boolean(move.captured)
      ) {
        aggressiveCount++;
      }
      if (isMoveEqualTrade(replay, move)) {
        tradeCount++;
      }
      if (moveTimeMs !== null) {
        totalTimeMs += moveTimeMs;
        measuredClockMoves++;
      }
    }
  }

  const opening = detectOpening(movesSan);
  const aggressionRatio =
    playerMoveCount > 0 ? aggressiveCount / playerMoveCount : 0.25;
  const tradeRatio = playerMoveCount > 0 ? tradeCount / playerMoveCount : 0.1;
  const avgMoveTimeMs =
    measuredClockMoves > 0
      ? Math.round(totalTimeMs / measuredClockMoves)
      : defaultMoveTimeMs;

  const aggressionScore = Math.max(
    10,
    Math.min(98, Math.round(25 + aggressionRatio * 145))
  );
  const complexityScore = Math.max(
    15,
    Math.min(96, Math.round(55 + (aggressionRatio - tradeRatio) * 85))
  );
  const solidityScore = Math.max(
    20,
    Math.min(94, Math.round(74 - aggressionRatio * 24 + tradeRatio * 18))
  );
  const speedScore = Math.max(
    15,
    Math.min(98, Math.round(100 - Math.min(80, avgMoveTimeMs / 180)))
  );

  // Use ELO tag when available for a realistic baseline accuracy on fast-imported games
  const estimatedAccuracy = playerElo
    ? Math.max(45, Math.min(92, Math.round(40 + (playerElo - 600) * 0.028)))
    : 74;

  const summaryStats: GameSummaryStats = {
    acpl: Math.max(15, Math.round((100 - estimatedAccuracy) * 1.4)),
    accuracyPercent: estimatedAccuracy,
    aggressionScore,
    solidityScore,
    complexityScore,
    speedScore,
    blundersCount: 0,
    mistakesCount: 0,
    inaccuraciesCount: 0,
    avgMoveTimeMs,
    openingName: opening.name,
    playerElo,
  };

  const whiteHeader = extractHeader(pgnText, "White");
  const blackHeader = extractHeader(pgnText, "Black");
  const whiteEloHeader = extractHeader(pgnText, "WhiteElo");
  const blackEloHeader = extractHeader(pgnText, "BlackElo");
  if (whiteHeader) replay.header("White", whiteHeader);
  if (blackHeader) replay.header("Black", blackHeader);
  if (whiteEloHeader) replay.header("WhiteElo", whiteEloHeader);
  if (blackEloHeader) replay.header("BlackElo", blackEloHeader);
  if (result !== "*") replay.header("Result", result);

  return {
    pgn: replay.pgn() || pgnText,
    playerColor,
    result,
    moveMetrics: [],
    summaryStats,
    playerElo,
    opponentName,
  };
}

/**
 * Parses a single PGN string, validates it via chess.js, and builds its MoveTelemetry array.
 * Automatically extracts [%clk] timestamps from Lichess and Chess.com PGNs when available.
 */
export function parseAndAnalyzePgn(
  pgnText: string,
  defaultColor: PlayerColor = "w",
  targetUsername?: string,
  defaultMoveTimeMs: number = 3200
): ParsedImportGame | null {
  const verifier = new Chess();
  try {
    verifier.loadPgn(pgnText);
  } catch {
    return null;
  }

  const history = verifier.history({ verbose: true });
  if (history.length < 4) return null;

  const { playerColor, playerElo, opponentName, result } = resolveCommonPgnMeta(
    pgnText,
    verifier,
    defaultColor,
    targetUsername
  );

  const clockMap = extractClockMapMs(verifier);
  const prevClockByColor: { w: number | null; b: number | null } = {
    w: null,
    b: null,
  };

  const replay = new Chess();
  const moveMetrics: MoveTelemetry[] = [];

  for (let i = 0; i < history.length; i++) {
    const fenBefore = replay.fen();
    const san = history[i].san;
    const moveColor = history[i].color;

    replay.move(san);
    const fenAfter = replay.fen();

    let moveTimeMs = Math.max(
      400,
      Math.round(defaultMoveTimeMs * (0.75 + Math.random() * 0.5))
    );

    const currentClock = clockMap.get(fenAfter);
    if (currentClock !== undefined) {
      const prevClock = prevClockByColor[moveColor];
      if (prevClock !== null && prevClock >= currentClock) {
        moveTimeMs = Math.min(
          120_000,
          Math.max(250, prevClock - currentClock)
        );
      }
      prevClockByColor[moveColor] = currentClock;
    }

    const telemetryItem = analyzeSingleMoveTelemetry(
      fenBefore,
      san,
      moveTimeMs,
      i + 1,
      1
    );
    if (telemetryItem) {
      moveMetrics.push(telemetryItem);
    }
  }

  const whiteHeader = extractHeader(pgnText, "White");
  const blackHeader = extractHeader(pgnText, "Black");
  const whiteEloHeader = extractHeader(pgnText, "WhiteElo");
  const blackEloHeader = extractHeader(pgnText, "BlackElo");
  if (whiteHeader) replay.header("White", whiteHeader);
  if (blackHeader) replay.header("Black", blackHeader);
  if (whiteEloHeader) replay.header("WhiteElo", whiteEloHeader);
  if (blackEloHeader) replay.header("BlackElo", blackEloHeader);
  if (result !== "*") replay.header("Result", result);

  return {
    pgn: replay.pgn() || pgnText,
    playerColor,
    result,
    moveMetrics,
    playerElo,
    opponentName,
  };
}
