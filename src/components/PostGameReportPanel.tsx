"use client";

import React from "react";
import Link from "next/link";
import { resolveMoveComparison } from "@/lib/chess-engine";
import { useLanguage } from "@/components/LanguageProvider";
import type {
  GameResult,
  GameSummaryStats,
  MoveClassification,
  MoveTelemetry,
  PlayerColor,
} from "@/types/chess";

const CLASSIFICATION_BADGES: Record<
  MoveClassification,
  { en: string; fr: string; className: string }
> = {
  book: {
    en: "Book",
    fr: "Théorie",
    className: "bg-sky-500/15 text-sky-300 border-slate-700",
  },
  best: {
    en: "Best",
    fr: "Meilleur",
    className: "bg-emerald-500/15 text-emerald-300 border-slate-700",
  },
  good: {
    en: "Good",
    fr: "Bon coup",
    className: "bg-teal-500/15 text-teal-300 border-slate-700",
  },
  inaccuracy: {
    en: "Inaccuracy ?!",
    fr: "Imprécision ?!",
    className: "bg-amber-500/15 text-amber-300 border-slate-700",
  },
  mistake: {
    en: "Mistake ?",
    fr: "Erreur ?",
    className: "bg-orange-500/15 text-orange-300 border-slate-700",
  },
  blunder: {
    en: "Blunder ??",
    fr: "Gaffe ??",
    className: "bg-rose-500/15 text-rose-300 border-slate-700",
  },
};

interface PostGameReportPanelProps {
  gameStatus: { over: boolean; result: GameResult; reason: string };
  savingGame: boolean;
  savedGameId: string | null;
  saveError: string | null;
  gamesCount: number;
  playerColor: PlayerColor;
  postGameSummary: GameSummaryStats;
  telemetry: MoveTelemetry[];
  inspectPly: number | null;
  filterErrorsOnly: boolean;
  onToggleFilterErrors: () => void;
  onStepInspectPly: (ply: number) => void;
  onSelectMove: (move: MoveTelemetry) => void;
  onPlayAgain: () => void;
  onExportPgn: () => void;
}

export function PostGameReportPanel({
  gameStatus,
  savingGame,
  savedGameId,
  saveError,
  gamesCount,
  playerColor,
  postGameSummary,
  telemetry,
  inspectPly,
  filterErrorsOnly,
  onToggleFilterErrors,
  onStepInspectPly,
  onSelectMove,
  onPlayAgain,
  onExportPgn,
}: PostGameReportPanelProps) {
  const { locale, tx } = useLanguage();

  const inspectedMove =
    inspectPly !== null && inspectPly > 0
      ? telemetry[inspectPly - 1] ?? null
      : telemetry[telemetry.length - 1] ?? null;

  const inspectedComparison = inspectedMove
    ? resolveMoveComparison(inspectedMove)
    : null;

  const filteredTelemetry = filterErrorsOnly
    ? telemetry.filter(
        (m) =>
          m.classification === "inaccuracy" ||
          m.classification === "mistake" ||
          m.classification === "blunder"
      )
    : telemetry;

  return (
    <>
      <div className="rounded-xl border border-slate-700 bg-arena-900 p-4">
        <h3 className="text-sm font-bold text-white">
          {gameStatus.reason} ({gameStatus.result})
        </h3>
        <p className="text-xs text-slate-300 mt-0.5">
          {savingGame
            ? tx("Saving telemetry...", "Enregistrement de la télémétrie en cours...")
            : savedGameId
              ? tx(
                  "Game and style profile saved to your account.",
                  "Partie et profil de style enregistrés dans ta base."
                )
              : saveError || ""}
        </p>

        <div className="mt-3 flex flex-wrap gap-2 pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={onPlayAgain}
            className="rounded-md bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            {tx("Play Again", "Rejouer une partie")}
          </button>
          <Link
            href="/games"
            className="rounded-md border border-slate-700 bg-arena-950 px-3.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-600"
          >
            {tx(`History & Import (${gamesCount})`, `Historique & Import (${gamesCount})`)}
          </Link>
          <button
            type="button"
            onClick={onExportPgn}
            className="rounded-md border border-slate-700 bg-arena-950 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 hover:border-slate-600"
          >
            {tx("Export PGN (.pgn)", "Exporter PGN (.pgn)")}
          </button>
          {gamesCount >= 3 && (
            <Link
              href="/clone"
              className="rounded-md bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              {tx("Generate my AI Clone", "Générer mon Clone IA")}
            </Link>
          )}
        </div>
      </div>

      {/* Post-Game Style DNA Summary */}
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-white">
            {tx("Match Style Report", "Bilan de Style de ta Partie")}
          </h2>
          <span className="font-mono text-[11px] text-slate-400">
            ACPL :{" "}
            <strong className="text-slate-200">
              {postGameSummary.acpl} cp
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-lg bg-arena-950 p-3 border border-slate-800">
            <div className="text-[11px] text-slate-400">
              {tx("Precision", "Précision")}
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
              {postGameSummary.accuracyPercent}%
            </div>
          </div>

          <div className="rounded-lg bg-arena-950 p-3 border border-slate-800">
            <div className="text-[11px] text-slate-400">
              {tx("Aggression", "Agressivité")}
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-rose-400">
              {postGameSummary.aggressionScore}
            </div>
          </div>

          <div className="rounded-lg bg-arena-950 p-3 border border-slate-800">
            <div className="text-[11px] text-slate-400">
              {tx("Solidity", "Solidité")}
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-sky-400">
              {postGameSummary.solidityScore}
            </div>
          </div>

          <div className="rounded-lg bg-arena-950 p-3 border border-slate-800">
            <div className="text-[11px] text-slate-400">
              {tx("Avg Tempo", "Cadence")}
            </div>
            <div className="mt-1 font-mono text-lg font-bold text-amber-400">
              {(postGameSummary.avgMoveTimeMs / 1000).toFixed(1)}s
            </div>
          </div>
        </div>
      </div>

      {/* Post-Game Move-by-Move Evaluation Inspector */}
      <div className="flex-1 flex flex-col rounded-xl border border-slate-800 bg-arena-900 p-5 min-h-[340px] max-h-[450px]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white">
              {tx(
                "Interactive Replay & Engine Comparison",
                "Rejeu Interactif & Comparateur Moteur"
              )}
            </h3>
            <p className="text-[11px] text-slate-400">
              {tx(
                "Use arrow keys ← / → or click any move",
                "Utilise les flèches clavier ← / → ou clique sur un coup"
              )}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-arena-950 p-1 font-mono text-xs">
            <button
              type="button"
              onClick={() => onStepInspectPly(0)}
              className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title={tx("Start of game", "Début de partie")}
            >
              |&lt;
            </button>
            <button
              type="button"
              onClick={() =>
                onStepInspectPly((inspectPly ?? telemetry.length) - 1)
              }
              className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title={tx("Previous move (←)", "Coup précédent (←)")}
            >
              &lt;
            </button>
            <span className="px-2 font-bold text-slate-200">
              {inspectPly ?? telemetry.length} / {telemetry.length}
            </span>
            <button
              type="button"
              onClick={() =>
                onStepInspectPly((inspectPly ?? telemetry.length) + 1)
              }
              className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title={tx("Next move (→)", "Coup suivant (→)")}
            >
              &gt;
            </button>
            <button
              type="button"
              onClick={() => onStepInspectPly(telemetry.length)}
              className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              title={tx("End of game", "Fin de partie")}
            >
              &gt;|
            </button>
          </div>
        </div>

        {inspectedMove && (
          <div className="mt-3 rounded-lg border border-slate-800 bg-arena-950 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs">
                <span className="font-bold text-white">
                  {tx("Move", "Coup")} {inspectedMove.moveNumber}
                  {inspectedMove.color === "w" ? "." : "..."}{" "}
                  {inspectedMove.san}
                </span>
                <span className="text-slate-500">
                  (
                  {inspectedMove.color === playerColor
                    ? tx("You", "Toi")
                    : tx("AI", "IA")}
                  )
                </span>
              </div>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  CLASSIFICATION_BADGES[inspectedMove.classification].className
                }`}
              >
                {locale === "fr"
                  ? CLASSIFICATION_BADGES[inspectedMove.classification].fr
                  : CLASSIFICATION_BADGES[inspectedMove.classification].en}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-slate-400">
                {tx("Loss:", "Perte :")}{" "}
                <strong className="text-slate-200">
                  {inspectedMove.cpLoss} cp
                </strong>{" "}
                • {tx("Time:", "Temps :")}{" "}
                {(inspectedMove.timeSpentMs / 1000).toFixed(1)}s
              </span>
              {inspectedComparison?.isSuboptimal ? (
                <span className="text-emerald-400">
                  {tx("Best move (green arrow):", "Meilleur coup (flèche verte) :")}{" "}
                  <strong>{inspectedComparison.bestSan}</strong>
                </span>
              ) : (
                <span className="text-emerald-400/90">
                  {tx("Validated move", "Coup validé")} (
                  {inspectedComparison?.bestSan ?? inspectedMove.san})
                </span>
              )}
            </div>
          </div>
        )}

        <div className="mt-2.5 flex items-center justify-between text-xs">
          <span className="text-slate-400">
            {filteredTelemetry.length}{" "}
            {tx("half-move(s) shown", "demi-coup(s) affiché(s)")}
          </span>
          <button
            type="button"
            onClick={onToggleFilterErrors}
            className={`rounded px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
              filterErrorsOnly
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border-slate-800 bg-arena-950 text-slate-400 hover:text-white"
            }`}
          >
            {filterErrorsOnly
              ? tx("Show all moves", "Afficher tous les coups")
              : tx(
                  "Filter mistakes (?! / ? / ??)",
                  "Filtrer les erreurs (?! / ? / ??)"
                )}
          </button>
        </div>

        <div className="mt-2.5 flex-1 overflow-y-auto space-y-2 pr-1">
          {filteredTelemetry.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {tx(
                "No inaccuracies or blunders detected in this game!",
                "Aucune imprécision ou gaffe détectée dans cette partie !"
              )}
            </div>
          ) : (
            filteredTelemetry.map((m) => {
              const isUserMove = m.color === playerColor;
              const badge = CLASSIFICATION_BADGES[m.classification];
              const isInspected = inspectPly === m.ply;
              return (
                <button
                  key={m.ply}
                  type="button"
                  onClick={() => onSelectMove(m)}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs border text-left transition-colors ${
                    isInspected
                      ? "border-slate-600 bg-arena-800"
                      : isUserMove
                        ? "bg-arena-950 border-slate-800 hover:border-slate-700"
                        : "bg-arena-950/40 border-slate-800/40 text-slate-400 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-500 w-7">
                      {m.moveNumber}
                      {m.color === "w" ? "." : "..."}
                    </span>
                    <span className="font-bold text-white font-mono text-sm">
                      {m.san}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      ({isUserMove ? tx("You", "Toi") : tx("AI", "IA")})
                    </span>
                    {m.bestMoveSan &&
                      m.bestMoveSan !== m.san &&
                      (m.classification === "inaccuracy" ||
                        m.classification === "mistake" ||
                        m.classification === "blunder") && (
                        <span className="font-mono text-[10px] text-emerald-400">
                          → {m.bestMoveSan}
                        </span>
                      )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {m.isAggressivePush && (
                      <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                        {tx("Aggressive", "Offensif")}
                      </span>
                    )}
                    {m.isTrade && (
                      <span className="rounded bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-medium text-purple-300">
                        {tx("Trade", "Échange")}
                      </span>
                    )}
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                    >
                      {locale === "fr" ? badge.fr : badge.en}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 w-9 text-right">
                      {(m.timeSpentMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
