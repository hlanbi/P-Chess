"use client";

import React, { useMemo, useState } from "react";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { inspectOpeningTrieAtFen } from "@/lib/pgn-exporter";
import { detectOpening } from "@/lib/openings";
import { localizeOpeningName } from "@/lib/i18n";
import { useLanguage } from "@/components/LanguageProvider";
import type { OpeningSummaryItem, OpeningTrie } from "@/types/chess";

interface OpeningTrieExplorerProps {
  openingBook: OpeningTrie;
  favoriteOpenings: OpeningSummaryItem[];
}

export function OpeningTrieExplorer({
  openingBook,
  favoriteOpenings,
}: OpeningTrieExplorerProps) {
  const { locale, tx } = useLanguage();
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [boardOrientation, setBoardOrientation] = useState<"white" | "black">(
    "white"
  );

  const currentChess = useMemo(() => {
    const c = new Chess();
    for (const san of movesSan) {
      try {
        c.move(san);
      } catch {
        break;
      }
    }
    return c;
  }, [movesSan]);

  const currentFen = currentChess.fen();
  const detectedOpening = useMemo(
    () => detectOpening(movesSan),
    [movesSan]
  );

  const trieNode = useMemo(
    () => inspectOpeningTrieAtFen(openingBook, currentFen),
    [openingBook, currentFen]
  );

  // Build arrows on the board for memorized repertoire moves at the current FEN
  const bookArrows = useMemo(() => {
    const arrows: Array<[Square, Square, string?]> = [];
    for (let i = 0; i < Math.min(3, trieNode.moves.length); i++) {
      const item = trieNode.moves[i];
      const probe = new Chess(currentFen);
      try {
        const m = probe.move(item.san);
        if (m) {
          arrows.push([
            m.from as Square,
            m.to as Square,
            i === 0 ? "rgba(16, 185, 129, 0.9)" : "rgba(56, 189, 248, 0.75)",
          ]);
        }
      } catch {
        // Ignore invalid book entry
      }
    }
    return arrows;
  }, [currentFen, trieNode.moves]);

  const playSanMove = (san: string) => {
    const probe = new Chess(currentFen);
    try {
      const m = probe.move(san);
      if (m) {
        setMovesSan((prev) => [...prev, m.san]);
      }
    } catch {
      // Ignore illegal move
    }
  };

  const handlePieceDrop = (
    sourceSquare: Square,
    targetSquare: Square,
    piece?: string
  ): boolean => {
    const promoChar = piece?.[1]?.toLowerCase();
    const promotion: "q" | "r" | "n" | "b" =
      promoChar === "r" || promoChar === "n" || promoChar === "b"
        ? promoChar
        : "q";

    const probe = new Chess(currentFen);
    try {
      const m = probe.move({
        from: sourceSquare,
        to: targetSquare,
        promotion,
      });
      if (!m) return false;
      setMovesSan((prev) => [...prev, m.san]);
      return true;
    } catch {
      return false;
    }
  };

  const loadFavoriteLine = (firstMovesStr: string, color: "w" | "b") => {
    const cleaned = firstMovesStr
      .replace(/\d+\.+/g, " ")
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const validSan: string[] = [];
    const probe = new Chess();
    for (const token of cleaned) {
      try {
        const m = probe.move(token);
        if (m) validSan.push(m.san);
      } catch {
        break;
      }
    }
    setBoardOrientation(color === "b" ? "black" : "white");
    setMovesSan(validSan);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-arena-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            {tx(
              "Interactive Opening Repertoire Explorer (OpeningTrie)",
              "Explorateur Interactif du Répertoire (OpeningTrie)"
            )}
          </h3>
          <p className="text-xs text-slate-400">
            {tx(
              "Play a move on the board or click a branch to inspect frequencies memorized by your clone.",
              "Joue un coup sur l'échiquier ou clique sur une variante pour inspecter les fréquences mémorisées par ton clone."
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setBoardOrientation((o) => (o === "white" ? "black" : "white"))
            }
            className="rounded border border-slate-700 bg-arena-950 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
          >
            {tx("Flip", "Inverser")}
          </button>
          <button
            type="button"
            disabled={movesSan.length === 0}
            onClick={() => setMovesSan((prev) => prev.slice(0, -1))}
            className="rounded border border-slate-700 bg-arena-950 px-2.5 py-1 font-mono text-xs text-slate-300 hover:text-white disabled:opacity-40"
          >
            {tx("← Back", "← Coup préc.")}
          </button>
          <button
            type="button"
            disabled={movesSan.length === 0}
            onClick={() => setMovesSan([])}
            className="rounded border border-slate-700 bg-arena-950 px-2.5 py-1 text-xs text-slate-300 hover:text-white disabled:opacity-40"
          >
            {tx("Start", "Départ")}
          </button>
        </div>
      </div>

      {/* Interactive Mini-Board + Frequency Table */}
      <div className="grid gap-4 sm:grid-cols-2 items-start">
        <div className="max-w-[260px] mx-auto w-full overflow-hidden rounded-lg border border-slate-800 bg-arena-950">
          <Chessboard
            id="OpeningTrieExplorerBoard"
            position={currentFen}
            boardOrientation={boardOrientation}
            onPieceDrop={(s, t, piece) =>
              handlePieceDrop(s as Square, t as Square, piece)
            }
            customArrows={bookArrows}
            customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
            customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
            animationDuration={75}
          />
        </div>

        <div className="space-y-3">
          <div className="rounded-lg border border-slate-800 bg-arena-950 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-300">
                {detectedOpening.eco} •{" "}
                {localizeOpeningName(detectedOpening.name, locale)}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {tx("Turn:", "Trait :")}{" "}
                {trieNode.turnColor === "w"
                  ? tx("White", "Blancs")
                  : tx("Black", "Noirs")}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-400 truncate">
              {movesSan.length === 0
                ? tx("Starting position (1. ?)", "Position initiale (1. ?)")
                : movesSan
                    .map((m, idx) =>
                      idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.${m}` : m
                    )
                    .join(" ")}
            </p>
          </div>

          {trieNode.moves.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {tx(
                  `Memorized moves in this position (${trieNode.totalOccurrences} occ.)`,
                  `Coups mémorisés dans cette position (${trieNode.totalOccurrences} occ.)`
                )}
              </div>
              {trieNode.moves.map((m) => (
                <button
                  key={m.san}
                  type="button"
                  onClick={() => playSanMove(m.san)}
                  className="w-full rounded-lg border border-slate-800 bg-arena-950 p-2.5 text-left transition-colors hover:border-slate-600"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-white">
                      {m.san}
                    </span>
                    <span className="font-mono text-emerald-400 font-bold">
                      {m.frequencyPct}% ({m.count}x)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${m.frequencyPct}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-arena-950 p-3 text-xs text-slate-400 leading-relaxed">
              {tx(
                "No player move recorded at this ply for ",
                "Aucun coup du joueur enregistré à ce demi-coup pour les "
              )}
              <strong className="text-slate-200">
                {trieNode.turnColor === "w"
                  ? tx("White", "Blancs")
                  : tx("Black", "Noirs")}
              </strong>
              {tx(
                ". Move a piece on the board to advance or pick a favorite opening below.",
                ". Déplace une pièce sur l'échiquier pour avancer au coup suivant ou sélectionne une ouverture favorite ci-dessous."
              )}
            </div>
          )}
        </div>
      </div>

      {/* Favorite Openings Quick Jump */}
      {favoriteOpenings.length > 0 && (
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="text-xs font-bold text-slate-300">
            {tx(
              "Quick jump to your favorite openings:",
              "Accès rapide à tes ouvertures favorites :"
            )}
          </div>
          <div className="space-y-2">
            {favoriteOpenings.map((op, i) => (
              <div
                key={i}
                onClick={() => loadFavoriteLine(op.firstMoves, op.color)}
                className="cursor-pointer flex items-center justify-between rounded-lg border border-slate-800 bg-arena-950 px-3.5 py-2 text-xs hover:border-slate-600 transition-colors"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">
                      {localizeOpeningName(op.name, locale)}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {op.color === "w"
                        ? tx("White", "Blancs")
                        : tx("Black", "Noirs")}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-slate-400 mt-0.5">
                    {op.firstMoves}
                  </p>
                </div>
                <div className="text-right font-mono">
                  <span className="font-bold text-emerald-400">
                    {op.count}{" "}
                    {tx(
                      op.count === 1 ? "game" : "games",
                      op.count > 1 ? "parties" : "partie"
                    )}
                  </span>
                  <span className="block text-[10px] text-slate-500">
                    {tx("Win rate:", "Victoires :")} {op.winRate}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
