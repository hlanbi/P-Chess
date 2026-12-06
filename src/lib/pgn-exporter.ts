import { Chess } from "chess.js";
import { normalizeFen } from "./openings";
import type {
  MoveClassification,
  MoveTelemetry,
  OpeningTrie,
  PlayerColor,
} from "../types/chess";

export interface AnnotatedPgnExportInput {
  pgn: string;
  openingName?: string | null;
  playerColor: PlayerColor;
  result: string;
  playerName?: string;
  opponentName?: string;
  moveMetrics: MoveTelemetry[];
}

const CLASSIFICATION_GLYPH: Record<MoveClassification, string> = {
  book: "",
  best: "",
  good: "",
  inaccuracy: "?!",
  mistake: "?",
  blunder: "??",
};

function formatEvalPawns(cp: number): string {
  const pawns = cp / 100;
  const sign = pawns > 0 ? "+" : "";
  return `${sign}${pawns.toFixed(2)}`;
}

/**
 * Generates a standard PGN enriched with engine evaluation comments ({ [%eval +0.35] })
 * and tactical glyphs (?! / ? / ??) + missed optimal move annotations.
 * Compatible with Lichess Study, ChessBase, and standard PGN readers.
 */
export function buildAnnotatedPgn(input: AnnotatedPgnExportInput): string {
  const chess = new Chess();
  try {
    chess.loadPgn(input.pgn);
  } catch {
    return input.pgn;
  }

  const movesSan = chess.history();
  if (movesSan.length === 0) return input.pgn;

  const whiteName =
    input.playerColor === "w"
      ? input.playerName || "Joueur P-Chess"
      : input.opponentName || "Adversaire";
  const blackName =
    input.playerColor === "b"
      ? input.playerName || "Joueur P-Chess"
      : input.opponentName || "Adversaire";
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, ".");
  const resultTag =
    input.result === "1-0" ||
    input.result === "0-1" ||
    input.result === "1/2-1/2"
      ? input.result
      : "*";

  const headers = [
    `[Event "Analyse P-Chess Clone Lab"]`,
    `[Site "https://p-chess.local"]`,
    `[Date "${dateStr}"]`,
    `[White "${whiteName.replace(/"/g, "")}"]`,
    `[Black "${blackName.replace(/"/g, "")}"]`,
    `[Result "${resultTag}"]`,
    `[Opening "${(input.openingName || "Partie d'échecs").replace(/"/g, "")}"]`,
  ];

  const tokens: string[] = [];
  for (let i = 0; i < movesSan.length; i++) {
    const ply = i + 1;
    const moveNumber = Math.floor(i / 2) + 1;
    const isWhite = i % 2 === 0;
    const san = movesSan[i];
    const metric = input.moveMetrics.find((m) => m.ply === ply) ?? input.moveMetrics[i];

    const prefix = isWhite ? `${moveNumber}. ` : "";
    const glyph = metric ? CLASSIFICATION_GLYPH[metric.classification] ?? "" : "";

    let comment = "";
    if (metric) {
      const evalTag = `[%eval ${formatEvalPawns(metric.evalAfterCp)}]`;
      const needsBestNote =
        (metric.classification === "blunder" ||
          metric.classification === "mistake" ||
          metric.classification === "inaccuracy") &&
        metric.bestMoveSan &&
        metric.bestMoveSan !== san;

      comment = needsBestNote
        ? ` { ${evalTag} Meilleur: ${metric.bestMoveSan} (-${metric.cpLoss} cp) }`
        : ` { ${evalTag} }`;
    }

    tokens.push(`${prefix}${san}${glyph}${comment}`);
  }

  return `${headers.join("\n")}\n\n${tokens.join(" ")} ${resultTag}\n`;
}

export interface OpeningTrieMoveNode {
  san: string;
  count: number;
  frequencyPct: number;
}

export interface OpeningTriePositionSummary {
  normalizedFen: string;
  turnColor: PlayerColor;
  totalOccurrences: number;
  moves: OpeningTrieMoveNode[];
}

/**
 * Inspects a player's OpeningTrie at a given FEN position and returns the sorted
 * list of moves played by the user in that exact position with frequencies.
 */
export function inspectOpeningTrieAtFen(
  openingBook: OpeningTrie,
  fen: string
): OpeningTriePositionSummary {
  const normalized = normalizeFen(fen);
  const turnColor: PlayerColor = fen.split(" ")[1] === "b" ? "b" : "w";
  const record = openingBook[normalized] ?? {};
  const entries = Object.entries(record);
  const totalOccurrences = entries.reduce((sum, [, cnt]) => sum + cnt, 0);

  const moves: OpeningTrieMoveNode[] = entries
    .map(([san, count]) => ({
      san,
      count,
      frequencyPct:
        totalOccurrences > 0 ? Math.round((count / totalOccurrences) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    normalizedFen: normalized,
    turnColor,
    totalOccurrences,
    moves,
  };
}
