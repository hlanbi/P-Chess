"use client";

import { Chess } from "chess.js";
import {
  analyzeSingleMoveTelemetry,
  CandidateMoveAnalysis,
  classifyMoveByCpLoss,
  isMoveAggressivePush,
  isMoveEqualTrade,
  selectAiMove,
} from "./chess-engine";
import {
  CloneMoveDecision,
  selectCloneMove,
  selectCloneMoveFromCandidates,
  tryOpeningTrieMove,
} from "./clone-engine";
import { OPENING_BOOK } from "./openings";
import { stockfishClient } from "./stockfish-client";
import type {
  RawMoveInput,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "./chess.worker";
import type {
  MoveTelemetry,
  OpeningTrie,
  PersonaConfig,
  PlayerColor,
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
 * Pre-warms the Stockfish 19 WASM Web Worker in the background so the first move is instant.
 */
export function warmupStockfishEngine(): Promise<boolean> {
  return stockfishClient.ensureReady();
}

/**
 * Computes the AI Arena opponent's move using Stockfish 19 WASM Multi-PV (depth 9-12)
 * with calibrated ELO temperatures per level (1-5), falling back to the TS Web Worker.
 */
export async function selectAiMoveAsync(
  fen: string,
  level: number,
  moveHistorySan: string[]
): Promise<CandidateMoveAnalysis | null> {
  // Standard opening book variety for Levels 3-5 during the first 10 plies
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
      const probe = new Chess(fen);
      try {
        const m = probe.move(chosenSan);
        if (m) {
          const sfFast = await stockfishClient.analyzeMultiPV(fen, {
            multiPv: 6,
            depth: 8,
            movetimeMs: 140,
          });
          const hit = sfFast?.find((c) => c.san === m.san);
          if (hit) return hit;
        }
      } catch {
        // Fall through to full search
      }
    }
  }

  // Primary engine: Stockfish 19 WASM Multi-PV
  if (stockfishClient.isAvailable()) {
    const depth = level >= 5 ? 13 : level >= 4 ? 11 : level >= 3 ? 10 : 8;
    const movetimeMs = level >= 4 ? 420 : level >= 3 ? 300 : 180;
    const sfCandidates = await stockfishClient.analyzeMultiPV(fen, {
      multiPv: level >= 5 ? 3 : 8,
      depth,
      movetimeMs,
    });

    if (sfCandidates && sfCandidates.length > 0) {
      if (level >= 5) return sfCandidates[0];

      const maxCpByLevel: Record<number, number> = {
        1: 280,
        2: 180,
        3: 110,
        4: 55,
      };
      const tempByLevel: Record<number, number> = {
        1: 120,
        2: 65,
        3: 32,
        4: 15,
      };
      const cap = maxCpByLevel[level] ?? 100;
      const temp = tempByLevel[level] ?? 32;
      const viable = sfCandidates.filter((c) => c.cpLoss <= cap);
      const pool = viable.length > 0 ? viable : sfCandidates.slice(0, 2);

      const weights = pool.map((c) => Math.exp(-c.cpLoss / temp));
      const totalWeight = weights.reduce((acc, w) => acc + w, 0);
      let r = Math.random() * totalWeight;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) return pool[i];
      }
      return pool[0];
    }
  }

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
 * Clone Engine v3:
 * 1) Instant exact OpeningTrie check (plies 1..24, power-law weighted)
 * 2) Stockfish 19 WASM Multi-PV (10 candidates, depth 11) + Real ELO + OpeningSetupDNA + BehavioralDna
 * 3) Graceful fallback to the TS Web Worker if WASM is unavailable
 */
export async function selectCloneMoveAsync(
  fen: string,
  styleVector: StyleVector,
  openingBook: OpeningTrie,
  personaConfig: PersonaConfig,
  plyCount: number,
  estimatedElo: number = 1500
): Promise<CloneMoveDecision | null> {
  // Tier 1: Exact OpeningTrie lookup (0ms, no engine search needed)
  const bookDecision = tryOpeningTrieMove(
    fen,
    openingBook,
    personaConfig,
    plyCount
  );
  if (bookDecision) {
    return bookDecision;
  }

  // Tier 2-4: Stockfish 19 WASM Multi-PV conditioned by real ELO + StyleVector + BehavioralDna
  if (stockfishClient.isAvailable()) {
    const effectiveElo = styleVector.behavioralDna?.measuredElo ?? estimatedElo;
    const sfDepth = effectiveElo >= 1800 ? 12 : effectiveElo >= 1400 ? 11 : 10;
    const sfCandidates = await stockfishClient.analyzeMultiPV(fen, {
      multiPv: 10,
      depth: sfDepth,
      movetimeMs: 420,
    });

    if (sfCandidates && sfCandidates.length > 0) {
      return selectCloneMoveFromCandidates(
        fen,
        sfCandidates,
        styleVector,
        personaConfig,
        plyCount,
        effectiveElo,
        "stockfish19"
      );
    }
  }

  // Fallback: TypeScript Web Worker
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
            plyCount,
            estimatedElo
          )
        );
      }, 0);
    });
  }
}

/**
 * Analyzes a single move asynchronously. Uses Stockfish 19 WASM when already initialized
 * for accurate GM-grade centipawn loss & best move recommendations, with TS Worker fallback.
 */
export async function analyzeSingleMoveAsync(
  fenBefore: string,
  sanPlayed: string,
  timeSpentMs: number,
  ply: number,
  searchDepth: number = 1
): Promise<MoveTelemetry | null> {
  if (stockfishClient.isReady()) {
    const sfCandidates = await stockfishClient.analyzeMultiPV(fenBefore, {
      multiPv: 6,
      depth: 9,
      movetimeMs: 160,
    });

    if (sfCandidates && sfCandidates.length > 0) {
      const chess = new Chess(fenBefore);
      const color = chess.turn() as PlayerColor;
      const moveObj = chess.move(sanPlayed);
      if (moveObj) {
        const fenAfter = chess.fen();
        const bestCandidate = sfCandidates[0];
        const matched = sfCandidates.find((c) => c.san === moveObj.san);
        const evalBeforeWhiteCp = bestCandidate.evalWhiteCp;

        let evalAfterWhiteCp: number;
        let cpLoss: number;

        if (matched) {
          evalAfterWhiteCp = matched.evalWhiteCp;
          cpLoss = matched.cpLoss;
        } else {
          // Played move wasn't in top-6: evaluate resulting position directly with Stockfish
          const afterEval = await stockfishClient.analyzeMultiPV(fenAfter, {
            multiPv: 1,
            depth: 8,
            movetimeMs: 110,
          });
          if (afterEval && afterEval.length > 0) {
            evalAfterWhiteCp = afterEval[0].evalWhiteCp;
            const bestForMover = bestCandidate.evalActiveCp;
            const afterForMover =
              color === "w" ? evalAfterWhiteCp : -evalAfterWhiteCp;
            cpLoss = Math.max(0, bestForMover - afterForMover);
          } else {
            evalAfterWhiteCp = evalBeforeWhiteCp;
            cpLoss = 80;
          }
        }

        return {
          ply,
          moveNumber: Math.ceil(ply / 2),
          color,
          san: moveObj.san,
          uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ""}`,
          fenBefore,
          fenAfter,
          timeSpentMs: Math.max(100, Math.min(300_000, Math.round(timeSpentMs))),
          evalBeforeCp: Math.round(evalBeforeWhiteCp),
          evalAfterCp: Math.round(evalAfterWhiteCp),
          cpLoss: Math.round(cpLoss),
          classification: classifyMoveByCpLoss(cpLoss, ply),
          isCapture: Boolean(moveObj.captured),
          isCheck: chess.inCheck(),
          isTrade: isMoveEqualTrade(chess, moveObj),
          isAggressivePush: isMoveAggressivePush(moveObj, color),
          bestMoveSan: bestCandidate.san,
          bestMoveUci: bestCandidate.uci,
        };
      }
    }
  }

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
