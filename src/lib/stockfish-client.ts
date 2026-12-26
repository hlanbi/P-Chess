"use client";

import { Chess, type Square } from "chess.js";
import {
  buildPieceDestKey,
  isMoveAggressivePush,
  isMoveEqualTrade,
  isMoveFianchetto,
  type CandidateMoveAnalysis,
} from "./chess-engine";
import type { PlayerColor } from "../types/chess";

const STOCKFISH_WORKER_URL = "/stockfish/stockfish-19-lite-single.js";

interface RawPvLine {
  multipv: number;
  depth: number;
  uci: string;
  evalActiveCp: number;
}

class StockfishEngineClient {
  private worker: Worker | null = null;
  private initPromise: Promise<boolean> | null = null;
  private ready = false;
  private failed = false;
  private queue: Promise<unknown> = Promise.resolve();
  private lineListeners: Set<(line: string) => void> = new Set();

  public isAvailable(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof Worker !== "undefined" &&
      typeof WebAssembly !== "undefined" &&
      !this.failed
    );
  }

  public isReady(): boolean {
    return this.ready && !this.failed && this.worker !== null;
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  private waitForLine(
    predicate: (line: string) => boolean,
    timeoutMs: number
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.lineListeners.delete(handler);
          reject(new Error("Stockfish response timeout"));
        }
      }, timeoutMs);

      const handler = (line: string) => {
        if (predicate(line)) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            this.lineListeners.delete(handler);
            resolve(line);
          }
        }
      };

      this.lineListeners.add(handler);
    });
  }

  public async ensureReady(): Promise<boolean> {
    if (!this.isAvailable()) return false;
    if (this.ready && this.worker) return true;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<boolean>((resolve) => {
      try {
        const w = new Worker(STOCKFISH_WORKER_URL);
        this.worker = w;

        w.onmessage = (event: MessageEvent<unknown>) => {
          const text =
            typeof event.data === "string"
              ? event.data
              : String(event.data ?? "");
          for (const line of text.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            this.lineListeners.forEach((fn) => fn(trimmed));
          }
        };

        w.onerror = () => {
          this.failed = true;
          this.ready = false;
          this.worker = null;
          resolve(false);
        };

        this.waitForLine((l) => l === "uciok", 10_000)
          .then(() => {
            this.send("setoption name Hash value 16");
            this.send("isready");
            return this.waitForLine((l) => l === "readyok", 8_000);
          })
          .then(() => {
            this.ready = true;
            resolve(true);
          })
          .catch(() => {
            this.failed = true;
            this.ready = false;
            try {
              w.terminate();
            } catch {
              // Ignore terminate error
            }
            this.worker = null;
            resolve(false);
          });

        this.send("uci");
      } catch {
        this.failed = true;
        this.ready = false;
        this.worker = null;
        resolve(false);
      }
    });

    return this.initPromise;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  /**
   * Runs genuine Stockfish 19 Multi-PV search in the browser Web Worker and maps
   * every PV candidate into a richly tagged CandidateMoveAnalysis object.
   */
  public async analyzeMultiPV(
    fen: string,
    options?: { multiPv?: number; depth?: number; movetimeMs?: number }
  ): Promise<CandidateMoveAnalysis[] | null> {
    const ok = await this.ensureReady();
    if (!ok || !this.worker) return null;

    const multiPv = Math.max(1, Math.min(14, options?.multiPv ?? 10));
    const depth = Math.max(4, Math.min(18, options?.depth ?? 11));
    const movetimeMs = Math.max(80, Math.min(2500, options?.movetimeMs ?? 420));

    return this.enqueue(async () => {
      if (!this.worker || this.failed) return null;

      const chess = new Chess(fen);
      const legalCount = chess.moves().length;
      if (legalCount === 0) return [];
      const effectiveMultiPv = Math.min(multiPv, legalCount);

      const pvMap = new Map<number, RawPvLine>();

      const lineHandler = (line: string) => {
        if (!line.startsWith("info ") || !line.includes(" pv ")) return;
        const depthMatch = line.match(/\bdepth\s+(\d+)/);
        const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
        const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
        const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);

        if (!scoreMatch || !pvMatch) return;
        const parsedDepth = depthMatch ? parseInt(depthMatch[1], 10) : 1;
        const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
        const scoreType = scoreMatch[1];
        const rawVal = parseInt(scoreMatch[2], 10);

        let evalActiveCp: number;
        if (scoreType === "mate") {
          // Convert mate-in-N to bounded centipawn equivalent preserving mate urgency
          evalActiveCp =
            rawVal > 0
              ? 9500 - Math.min(400, rawVal * 25)
              : -9500 + Math.min(400, Math.abs(rawVal) * 25);
        } else {
          evalActiveCp = Math.max(-9000, Math.min(9000, rawVal));
        }

        const existing = pvMap.get(mpv);
        if (!existing || parsedDepth >= existing.depth) {
          pvMap.set(mpv, {
            multipv: mpv,
            depth: parsedDepth,
            uci: pvMatch[1],
            evalActiveCp,
          });
        }
      };

      this.lineListeners.add(lineHandler);
      try {
        this.send(`setoption name MultiPV value ${effectiveMultiPv}`);
        this.send(`position fen ${fen}`);
        const donePromise = this.waitForLine(
          (l) => l.startsWith("bestmove "),
          movetimeMs + 3500
        );
        this.send(`go depth ${depth} movetime ${movetimeMs}`);
        await donePromise;
      } catch {
        this.send("stop");
        return null;
      } finally {
        this.lineListeners.delete(lineHandler);
      }

      if (pvMap.size === 0) return null;

      return mapStockfishLinesToCandidates(fen, Array.from(pvMap.values()));
    });
  }
}

export function mapStockfishLinesToCandidates(
  fen: string,
  lines: Array<{ uci: string; evalActiveCp: number }>
): CandidateMoveAnalysis[] {
  const activeColor = new Chess(fen).turn() as PlayerColor;
  const seenUci = new Set<string>();
  const evaluated: CandidateMoveAnalysis[] = [];

  for (const item of lines) {
    if (seenUci.has(item.uci)) continue;
    seenUci.add(item.uci);

    const chess = new Chess(fen);
    const from = item.uci.slice(0, 2) as Square;
    const to = item.uci.slice(2, 4) as Square;
    const promotion = item.uci.length >= 5 ? item.uci[4] : undefined;

    let moveObj: ReturnType<typeof chess.move> | null = null;
    try {
      moveObj = chess.move({ from, to, promotion });
    } catch {
      continue;
    }
    if (!moveObj) continue;

    const evalWhiteCp =
      activeColor === "w" ? item.evalActiveCp : -item.evalActiveCp;
    const isCapture = Boolean(moveObj.captured);
    const isCheck = chess.inCheck();
    const isTrade = isMoveEqualTrade(chess, moveObj);
    const isAggressivePush = isMoveAggressivePush(moveObj, activeColor);
    const castleSide =
      moveObj.san === "O-O"
        ? "kingside"
        : moveObj.san === "O-O-O"
          ? "queenside"
          : null;
    const isCastle = castleSide !== null;
    const isQueenTrade = moveObj.piece === "q" && moveObj.captured === "q";
    const isFianchetto = isMoveFianchetto(moveObj, activeColor);
    const isWingPawnPush =
      moveObj.piece === "p" &&
      (moveObj.to[0] === "a" ||
        moveObj.to[0] === "b" ||
        moveObj.to[0] === "g" ||
        moveObj.to[0] === "h");
    const pieceDestKey = buildPieceDestKey(moveObj);

    evaluated.push({
      san: moveObj.san,
      uci: item.uci,
      from: moveObj.from,
      to: moveObj.to,
      piece: moveObj.piece,
      evalWhiteCp,
      evalActiveCp: item.evalActiveCp,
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

  if (evaluated.length === 0) return [];
  evaluated.sort((a, b) => b.evalActiveCp - a.evalActiveCp);
  const bestEval = evaluated[0].evalActiveCp;
  for (const c of evaluated) {
    c.cpLoss = Math.max(0, bestEval - c.evalActiveCp);
  }
  return evaluated;
}

export const stockfishClient = new StockfishEngineClient();
