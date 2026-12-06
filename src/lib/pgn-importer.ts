import { Chess } from "chess.js";
import { analyzeSingleMoveTelemetry } from "./chess-engine";
import type { GameResult, MoveTelemetry, PlayerColor } from "../types/chess";

export interface ParsedImportGame {
  pgn: string;
  playerColor: PlayerColor;
  result: GameResult;
  moveMetrics: MoveTelemetry[];
  playerElo?: number;
  opponentName?: string;
}

/**
 * Splits a multi-game PGN string into individual PGN chunks (capped at maxGames).
 */
export function splitMultiPgn(rawText: string, maxGames: number = 15): string[] {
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

  return {
    pgn: replay.pgn() || pgnText,
    playerColor,
    result,
    moveMetrics,
    playerElo,
    opponentName,
  };
}
