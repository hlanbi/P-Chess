"use client";

import {
  analyzeSingleMoveTelemetry,
  CandidateMoveAnalysis,
  selectAiMove,
} from "./chess-engine";
import { CloneMoveDecision, selectCloneMove } from "./clone-engine";
import type {
  RawMoveInput,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "./chess.worker";
import type {
  MoveTelemetry,
  OpeningTrie,
  PersonaConfig,
  StyleVector,
} from "../types/chess";

let sharedWorker: Worker | null = null;
let workerFailed = false;
let reqCounter = 0;

const pendingCallbacks = new Map<
  string,
  {
    resolve: (val: unknown) => void;
    reject: (err: Error) => void;
  }
>();

function getOrCreateWorker(): Worker | null {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }
  if (workerFailed) return null;
  if (sharedWorker) return sharedWorker;

  try {
    const worker = new Worker(new URL("./chess.worker.ts", import.meta.url));
    worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
      const data = event.data;
      if (!data || !data.id) return;
      const pending = pendingCallbacks.get(data.id);
      if (!pending) return;
      pendingCallbacks.delete(data.id);

      if (data.ok) {
        pending.resolve(data.result);
      } else {
        pending.reject(new Error(data.error));
      }
    };
    worker.onerror = () => {
      workerFailed = true;
      sharedWorker = null;
      pendingCallbacks.forEach((p) =>
        p.reject(new Error("Web Worker interrupted"))
      );
      pendingCallbacks.clear();
    };
    sharedWorker = worker;
    return sharedWorker;
  } catch {
    workerFailed = true;
    return null;
  }
}

function dispatchToWorker<T>(
  msgWithoutId: Omit<WorkerRequestMessage, "id">
): Promise<T> {
  const worker = getOrCreateWorker();
  if (!worker) {
    return Promise.reject(new Error("Worker unavailable"));
  }

  reqCounter += 1;
  const id = `cw_${Date.now()}_${reqCounter}`;
  const fullMessage = { ...msgWithoutId, id } as WorkerRequestMessage;

  return new Promise<T>((resolve, reject) => {
    pendingCallbacks.set(id, {
      resolve: resolve as (val: unknown) => void,
      reject,
    });
    worker.postMessage(fullMessage);
  });
}

/**
 * Computes the AI's move asynchronously in the dedicated Web Worker.
 */
export async function selectAiMoveAsync(
  fen: string,
  level: number,
  moveHistorySan: string[]
): Promise<CandidateMoveAnalysis | null> {
  try {
    return await dispatchToWorker<CandidateMoveAnalysis | null>({
      type: "SELECT_AI_MOVE",
      payload: { fen, level, moveHistorySan },
    });
  } catch {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(selectAiMove(fen, level, moveHistorySan));
      }, 0);
    });
  }
}

/**
 * Computes the Clone Bot's move asynchronously in the dedicated Web Worker.
 */
export async function selectCloneMoveAsync(
  fen: string,
  styleVector: StyleVector,
  openingBook: OpeningTrie,
  personaConfig: PersonaConfig,
  plyCount: number
): Promise<CloneMoveDecision | null> {
  try {
    return await dispatchToWorker<CloneMoveDecision | null>({
      type: "SELECT_CLONE_MOVE",
      payload: { fen, plyCount, styleVector, openingBook, personaConfig },
    });
  } catch {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(
          selectCloneMove(
            fen,
            styleVector,
            openingBook,
            personaConfig,
            plyCount
          )
        );
      }, 0);
    });
  }
}

/**
 * Analyzes a single move asynchronously in the dedicated Web Worker.
 */
export async function analyzeSingleMoveAsync(
  fenBefore: string,
  sanPlayed: string,
  timeSpentMs: number,
  ply: number,
  searchDepth: number = 1
): Promise<MoveTelemetry | null> {
  try {
    return await dispatchToWorker<MoveTelemetry | null>({
      type: "ANALYZE_SINGLE_MOVE",
      payload: { fenBefore, sanPlayed, timeSpentMs, ply, searchDepth },
    });
  } catch {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(
          analyzeSingleMoveTelemetry(
            fenBefore,
            sanPlayed,
            timeSpentMs,
            ply,
            searchDepth
          )
        );
      }, 0);
    });
  }
}

/**
 * Analyzes an entire game's recorded moves off the main thread in the Web Worker.
 */
export async function analyzeGameBatchAsync(
  moves: RawMoveInput[],
  searchDepth: number = 1
): Promise<MoveTelemetry[]> {
  try {
    return await dispatchToWorker<MoveTelemetry[]>({
      type: "ANALYZE_BATCH_MOVES",
      payload: { moves, searchDepth },
    });
  } catch {
    const out: MoveTelemetry[] = [];
    for (const rm of moves) {
      const item = await analyzeSingleMoveAsync(
        rm.fenBefore,
        rm.san,
        rm.timeSpentMs,
        rm.ply,
        searchDepth
      );
      if (item) out.push(item);
    }
    return out;
  }
}
