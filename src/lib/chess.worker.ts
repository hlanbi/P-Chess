/// <reference lib="webworker" />

import {
  analyzeSingleMoveTelemetry,
  CandidateMoveAnalysis,
  selectAiMove,
} from "./chess-engine";
import { CloneMoveDecision, selectCloneMove } from "./clone-engine";
import type {
  MoveTelemetry,
  OpeningTrie,
  PersonaConfig,
  PlayerColor,
  StyleVector,
} from "../types/chess";

export interface RawMoveInput {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  timeSpentMs: number;
}

export type WorkerRequestMessage =
  | {
      id: string;
      type: "SELECT_AI_MOVE";
      payload: {
        fen: string;
        level: number;
        moveHistorySan: string[];
      };
    }
  | {
      id: string;
      type: "SELECT_CLONE_MOVE";
      payload: {
        fen: string;
        plyCount: number;
        styleVector: StyleVector;
        openingBook: OpeningTrie;
        personaConfig: PersonaConfig;
      };
    }
  | {
      id: string;
      type: "ANALYZE_SINGLE_MOVE";
      payload: {
        fenBefore: string;
        sanPlayed: string;
        timeSpentMs: number;
        ply: number;
        searchDepth: number;
      };
    }
  | {
      id: string;
      type: "ANALYZE_BATCH_MOVES";
      payload: {
        moves: RawMoveInput[];
        searchDepth: number;
      };
    };

export type WorkerResponseMessage =
  | {
      id: string;
      ok: true;
      result:
        | CandidateMoveAnalysis
        | CloneMoveDecision
        | MoveTelemetry
        | MoveTelemetry[]
        | null;
    }
  | {
      id: string;
      ok: false;
      error: string;
    };

const ctx: DedicatedWorkerGlobalScope =
  self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequestMessage>) => {
  const msg = event.data;
  if (!msg || !msg.id) return;

  try {
    if (msg.type === "SELECT_AI_MOVE") {
      const { fen, level, moveHistorySan } = msg.payload;
      const result = selectAiMove(fen, level, moveHistorySan);
      ctx.postMessage({ id: msg.id, ok: true, result } satisfies WorkerResponseMessage);
      return;
    }

    if (msg.type === "SELECT_CLONE_MOVE") {
      const { fen, plyCount, styleVector, openingBook, personaConfig } =
        msg.payload;
      const result = selectCloneMove(
        fen,
        styleVector,
        openingBook,
        personaConfig,
        plyCount
      );
      ctx.postMessage({ id: msg.id, ok: true, result } satisfies WorkerResponseMessage);
      return;
    }

    if (msg.type === "ANALYZE_SINGLE_MOVE") {
      const { fenBefore, sanPlayed, timeSpentMs, ply, searchDepth } =
        msg.payload;
      const result = analyzeSingleMoveTelemetry(
        fenBefore,
        sanPlayed,
        timeSpentMs,
        ply,
        searchDepth
      );
      ctx.postMessage({ id: msg.id, ok: true, result } satisfies WorkerResponseMessage);
      return;
    }

    if (msg.type === "ANALYZE_BATCH_MOVES") {
      const { moves, searchDepth } = msg.payload;
      const batchResult: MoveTelemetry[] = [];
      for (const rm of moves) {
        const item = analyzeSingleMoveTelemetry(
          rm.fenBefore,
          rm.san,
          rm.timeSpentMs,
          rm.ply,
          searchDepth
        );
        if (item) batchResult.push(item);
      }
      ctx.postMessage({
        id: msg.id,
        ok: true,
        result: batchResult,
      } satisfies WorkerResponseMessage);
    }
  } catch (err) {
    ctx.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : "Worker execution error",
    } satisfies WorkerResponseMessage);
  }
};
