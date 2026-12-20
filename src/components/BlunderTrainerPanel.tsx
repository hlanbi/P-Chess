"use client";

import React, { useCallback, useMemo, useState } from "react";
import { Chessboard } from "react-chessboard";
import type { Square } from "chess.js";
import {
  type BlunderPuzzle,
  verifyPuzzleAttempt,
} from "@/lib/blunder-trainer";
import { useLanguage } from "@/components/LanguageProvider";
import type { MoveClassification } from "@/types/chess";

const BADGE_MAP: Record<
  MoveClassification,
  { en: string; fr: string; cls: string }
> = {
  book: {
    en: "Book",
    fr: "Théorie",
    cls: "bg-sky-500/15 text-sky-300 border-slate-700",
  },
  best: {
    en: "Best",
    fr: "Meilleur",
    cls: "bg-emerald-500/15 text-emerald-300 border-slate-700",
  },
  good: {
    en: "Good",
    fr: "Bon coup",
    cls: "bg-teal-500/15 text-teal-300 border-slate-700",
  },
  inaccuracy: {
    en: "Inaccuracy ?!",
    fr: "Imprécision ?!",
    cls: "bg-amber-500/15 text-amber-300 border-slate-700",
  },
  mistake: {
    en: "Mistake ?",
    fr: "Erreur ?",
    cls: "bg-orange-500/15 text-orange-300 border-slate-700",
  },
  blunder: {
    en: "Blunder ??",
    fr: "Gaffe ??",
    cls: "bg-rose-500/15 text-rose-300 border-slate-700",
  },
};

interface BlunderTrainerPanelProps {
  puzzles: BlunderPuzzle[];
  solvedIds: string[];
  onMarkSolved: (puzzleId: string) => void;
}

export function BlunderTrainerPanel({
  puzzles,
  solvedIds,
  onMarkSolved,
}: BlunderTrainerPanelProps) {
  const { locale, tx } = useLanguage();
  const [puzzleIndex, setPuzzleIndex] = useState<number>(0);
  const [puzzleBoardFen, setPuzzleBoardFen] = useState<string | null>(null);
  const [puzzleShowHint, setPuzzleShowHint] = useState<boolean>(false);
  const [puzzleRevealed, setPuzzleRevealed] = useState<boolean>(false);
  const [puzzleStatus, setPuzzleStatus] = useState<{
    type: "idle" | "success" | "error";
    text: string;
  }>({
    type: "idle",
    text: "",
  });

  const activePuzzle = useMemo(() => {
    if (puzzles.length === 0) return null;
    const safeIdx = Math.min(puzzleIndex, puzzles.length - 1);
    return puzzles[safeIdx] ?? puzzles[0];
  }, [puzzles, puzzleIndex]);

  const selectPuzzleAtIndex = useCallback(
    (nextIdx: number) => {
      if (puzzles.length === 0) return;
      const wrapped =
        ((nextIdx % puzzles.length) + puzzles.length) % puzzles.length;
      setPuzzleIndex(wrapped);
      setPuzzleBoardFen(null);
      setPuzzleShowHint(false);
      setPuzzleRevealed(false);
      setPuzzleStatus({
        type: "idle",
        text: "",
      });
    },
    [puzzles.length]
  );

  const handlePuzzleDrop = (
    sourceSq: Square,
    targetSq: Square,
    piece?: string
  ): boolean => {
    if (!activePuzzle || puzzleRevealed) return false;
    const attempt = verifyPuzzleAttempt(
      activePuzzle,
      sourceSq,
      targetSq,
      piece
    );
    if (!attempt.validMove) return false;

    if (attempt.correct) {
      setPuzzleBoardFen(attempt.fenAfterAttempt);
      setPuzzleRevealed(true);
      setPuzzleStatus({
        type: "success",
        text: tx(
          `Great find! ${activePuzzle.bestSan} avoids the -${activePuzzle.cpLoss} cp mistake (${activePuzzle.playedSan}).`,
          attempt.feedback
        ),
      });
      onMarkSolved(activePuzzle.id);
      return true;
    }

    setPuzzleStatus({
      type: "error",
      text: attempt.repeatedHistoricalBlunder
        ? tx(
            `You repeated your original mistake (${activePuzzle.playedSan}). Look for a stronger tactical move!`,
            attempt.feedback
          )
        : tx(
            `Not the strongest move here. Try again or use a hint!`,
            attempt.feedback
          ),
    });
    return false;
  };

  if (!activePuzzle) return null;

  const statusText =
    puzzleStatus.text ||
    tx(
      "Play on the board the stronger move you missed in this position.",
      "Joue sur l'échiquier le meilleur coup que tu avais manqué dans cette position."
    );

  return (
    <div className="grid gap-6 lg:grid-cols-2 rounded-xl border border-slate-800 bg-arena-900 p-6">
      {/* Left: Interactive Puzzle Board */}
      <div className="flex flex-col items-center">
        <div className="w-full max-w-[440px] overflow-hidden rounded-xl border border-slate-800 bg-arena-950">
          <Chessboard
            id="BlunderTrainerBoard"
            position={puzzleBoardFen ?? activePuzzle.fenBefore}
            boardOrientation={
              activePuzzle.playerColor === "w" ? "white" : "black"
            }
            arePiecesDraggable={!puzzleRevealed}
            onPieceDrop={(s, t, piece) =>
              handlePuzzleDrop(s as Square, t as Square, piece)
            }
            customSquareStyles={
              puzzleShowHint
                ? {
                    [activePuzzle.bestFrom]: {
                      backgroundColor: "rgba(245, 158, 11, 0.45)",
                    },
                  }
                : {}
            }
            customArrows={
              puzzleRevealed
                ? [
                    [
                      activePuzzle.playedFrom,
                      activePuzzle.playedTo,
                      "rgba(244, 63, 94, 0.85)",
                    ],
                    [
                      activePuzzle.bestFrom,
                      activePuzzle.bestTo,
                      "rgba(16, 185, 129, 0.92)",
                    ],
                  ]
                : [
                    [
                      activePuzzle.playedFrom,
                      activePuzzle.playedTo,
                      "rgba(244, 63, 94, 0.45)",
                    ],
                  ]
            }
            customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
            customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
            animationDuration={75}
          />
        </div>
      </div>

      {/* Right: Puzzle Context & Controls */}
      <div className="flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <span className="rounded border border-slate-700 bg-arena-950 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300">
                {tx("Puzzle", "Défi")} {puzzleIndex + 1} / {puzzles.length}
              </span>
              <span className="text-sm font-bold text-white">
                {activePuzzle.gameIndexLabel} : {activePuzzle.openingName}
              </span>
            </div>
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                BADGE_MAP[activePuzzle.classification].cls
              }`}
            >
              {locale === "fr"
                ? BADGE_MAP[activePuzzle.classification].fr
                : BADGE_MAP[activePuzzle.classification].en}{" "}
              (-{activePuzzle.cpLoss} cp)
            </span>
          </div>

          <div className="rounded-lg border border-slate-800 bg-arena-950 p-4 space-y-2">
            <div className="text-xs font-bold text-slate-200">
              {activePuzzle.playerColor === "w"
                ? tx("White to move", "Trait aux Blancs")
                : tx("Black to move", "Trait aux Noirs")}{" "}
              ({tx("Move", "Coup")} {activePuzzle.moveNumber})
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {tx(
                "In this position, the played move was ",
                "Dans cette position, le coup joué était "
              )}
              <strong className="font-mono text-rose-400">
                {activePuzzle.moveNumber}
                {activePuzzle.playerColor === "w" ? "." : "..."}{" "}
                {activePuzzle.playedSan}
              </strong>{" "}
              {tx(
                `(red arrow, -${activePuzzle.cpLoss} cp loss). Move the right piece on the board to find the best continuation!`,
                `(flèche rouge, perte de ${activePuzzle.cpLoss} cp). Déplace la bonne pièce sur l'échiquier pour trouver le meilleur coup !`
              )}
            </p>
          </div>

          <div
            className={`rounded-lg border p-4 text-xs font-medium ${
              puzzleStatus.type === "success"
                ? "border-slate-700 bg-emerald-500/10 text-emerald-300"
                : puzzleStatus.type === "error"
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                  : "border-slate-800 bg-arena-950 text-slate-300"
            }`}
          >
            {statusText}
          </div>

          {/* Quick List of Extracted Blunders */}
          <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1">
            {puzzles.map((p, idx) => {
              const solved = solvedIds.includes(p.id);
              const current = idx === puzzleIndex;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPuzzleAtIndex(idx)}
                  className={`w-full flex items-center justify-between rounded-md px-3 py-1.5 text-left text-xs border transition-colors ${
                    current
                      ? "border-slate-600 bg-arena-800 text-white"
                      : "border-slate-800 bg-arena-950/60 text-slate-400 hover:text-white"
                  }`}
                >
                  <span className="font-mono">
                    #{idx + 1} • {p.gameIndexLabel} ({tx("Move", "Coup")}{" "}
                    {p.moveNumber}.{" "}
                    <span className="text-rose-400">{p.playedSan}</span>)
                  </span>
                  <span className="font-mono text-[10px]">
                    {solved ? (
                      <strong className="text-emerald-400">
                        {tx("Solved", "Corrigé")}
                      </strong>
                    ) : (
                      <span>-{p.cpLoss} cp</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPuzzleShowHint(true)}
              disabled={puzzleRevealed}
              className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-slate-800 disabled:opacity-40"
            >
              {tx("Hint (Piece to move)", "Indice (Pièce à jouer)")}
            </button>
            <button
              type="button"
              onClick={() => {
                setPuzzleRevealed(true);
                setPuzzleStatus({
                  type: "success",
                  text: tx(
                    `Solution: the best move was ${activePuzzle.bestSan} (green arrow) instead of ${activePuzzle.playedSan}.`,
                    `Solution : le meilleur coup était ${activePuzzle.bestSan} (flèche verte) au lieu de ${activePuzzle.playedSan}.`
                  ),
                });
              }}
              disabled={puzzleRevealed}
              className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            >
              {tx("Show solution", "Voir la solution")}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => selectPuzzleAtIndex(puzzleIndex - 1)}
              className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 font-mono text-xs text-slate-300 hover:bg-slate-800"
            >
              {tx("← Previous", "← Précédent")}
            </button>
            <button
              type="button"
              onClick={() => selectPuzzleAtIndex(puzzleIndex + 1)}
              className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              {tx("Next puzzle →", "Défi suivant →")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
