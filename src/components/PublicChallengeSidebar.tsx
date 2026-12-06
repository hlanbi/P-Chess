"use client";

import React from "react";
import { StyleRadarChart } from "@/components/StyleRadarChart";
import type {
  GameSummaryStats,
  OpeningTrie,
  PersonaConfig,
  PlayerColor,
  StyleVector,
} from "@/types/chess";

export interface PublicChallengeItem {
  id: string;
  challengerName: string;
  challengerColor: PlayerColor;
  result: "win" | "loss" | "draw";
  movesCount: number;
  styleComparison: Partial<StyleVector>;
  createdAt: string;
}

export interface PublicBotData {
  id: string;
  slug: string;
  botName: string;
  ownerDisplayName: string;
  archetype: string;
  estimatedElo: number;
  gamesAnalyzed: number;
  confidence: number;
  styleVector: StyleVector;
  openingBook: OpeningTrie;
  personaConfig: PersonaConfig;
  stats: {
    totalChallenges: number;
    challengerWins: number;
    botWins: number;
    draws: number;
  };
  challenges: PublicChallengeItem[];
}

interface PublicChallengeSidebarProps {
  bot: PublicBotData;
  challengerName: string;
  challengerLiveStyle: Partial<StyleVector> | null;
  challengerSummary: GameSummaryStats | null;
  onExportAnnotatedPgn: () => void;
}

export function PublicChallengeSidebar({
  bot,
  challengerName,
  challengerLiveStyle,
  challengerSummary,
  onExportAnnotatedPgn,
}: PublicChallengeSidebarProps) {
  return (
    <div className="lg:col-span-5 space-y-6">
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-bold text-white">
            {challengerLiveStyle
              ? "Comparateur Radar : Ton Style vs Le Clone"
              : `ADN Échiquéen de ${bot.ownerDisplayName}`}
          </h2>
          <span className="font-mono text-[11px] text-slate-400">
            Fidélité : {bot.confidence}%
          </span>
        </div>

        <p className="text-xs text-slate-400 mb-4">
          {challengerLiveStyle
            ? "Le polygone ambre affiche ton style dans ce duel face à l'empreinte verte du Clone."
            : bot.personaConfig.bio}
        </p>

        <StyleRadarChart
          styleVector={bot.styleVector}
          compareVector={challengerLiveStyle}
          primaryLabel={bot.botName}
          compareLabel={challengerName || "Toi"}
          size={275}
        />

        {/* Post-Match Style Comparison & Precision Insights */}
        {challengerLiveStyle && challengerSummary && (
          <div className="mt-4 rounded-lg border border-slate-700 bg-arena-950 p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-amber-300">
                Bilan Post-Match ({challengerSummary.openingName})
              </span>
              <button
                type="button"
                onClick={onExportAnnotatedPgn}
                className="rounded border border-slate-700 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                Exporter PGN Annoté
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="rounded border border-slate-800 bg-arena-900 p-2">
                <div className="font-mono text-sm font-bold text-emerald-400">
                  {challengerSummary.accuracyPercent}%
                </div>
                <div className="text-[10px] text-slate-400">Précision</div>
              </div>
              <div className="rounded border border-slate-800 bg-arena-900 p-2">
                <div className="font-mono text-sm font-bold text-amber-300">
                  {challengerSummary.acpl} cP
                </div>
                <div className="text-[10px] text-slate-400">Perte moy.</div>
              </div>
              <div className="rounded border border-slate-800 bg-arena-900 p-2">
                <div className="font-mono text-sm font-bold text-rose-400">
                  {challengerSummary.blundersCount}
                </div>
                <div className="text-[10px] text-slate-400">Gaffes</div>
              </div>
            </div>

            <p className="text-slate-300 pt-1">
              • <strong>Agressivité :</strong> Toi{" "}
              <span className="text-amber-300 font-bold">
                {challengerLiveStyle.aggression}
              </span>{" "}
              vs Clone{" "}
              <span className="text-emerald-300 font-bold">
                {bot.styleVector.aggression}
              </span>{" "}
              ({(challengerLiveStyle.aggression ?? 50) >
              bot.styleVector.aggression
                ? "Tu as joué plus offensif que lui."
                : "Le Clone est plus agressif que toi."})
            </p>
            <p className="text-slate-300">
              • <strong>Précision tactique :</strong> Toi{" "}
              <span className="text-amber-300 font-bold">
                {challengerLiveStyle.precision}%
              </span>{" "}
              vs Clone{" "}
              <span className="text-emerald-300 font-bold">
                {bot.styleVector.precision}%
              </span>
            </p>
          </div>
        )}

        {/* Global W/D/L Scoreboard */}
        <div className="mt-5 grid grid-cols-3 gap-2.5 pt-4 border-t border-slate-800 text-center">
          <div className="rounded-lg bg-arena-950 p-2.5 border border-slate-800">
            <div className="font-mono text-lg font-bold text-emerald-400">
              {bot.stats.challengerWins}
            </div>
            <div className="text-[10px] text-slate-400">Victoires Amis</div>
          </div>
          <div className="rounded-lg bg-arena-950 p-2.5 border border-slate-800">
            <div className="font-mono text-lg font-bold text-rose-400">
              {bot.stats.botWins}
            </div>
            <div className="text-[10px] text-slate-400">Victoires Clone</div>
          </div>
          <div className="rounded-lg bg-arena-950 p-2.5 border border-slate-800">
            <div className="font-mono text-lg font-bold text-amber-400">
              {bot.stats.draws}
            </div>
            <div className="text-[10px] text-slate-400">Matchs Nuls</div>
          </div>
        </div>
      </div>

      {/* Friends Leaderboard Card */}
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
        <h3 className="text-sm font-bold text-white mb-4">
          Tableau des Scores des Amis ({bot.challenges.length})
        </h3>

        {bot.challenges.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-arena-950 p-6 text-center text-xs text-slate-400">
            Sois le premier à inscrire ton nom au classement contre{" "}
            <strong className="text-white">{bot.botName}</strong>.
          </div>
        ) : (
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {bot.challenges.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-arena-950 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-bold text-white">
                    {c.challengerName}
                  </span>
                  <span className="ml-2 font-mono text-[10px] text-slate-500">
                    ({c.challengerColor === "w" ? "Blancs" : "Noirs"} •{" "}
                    {c.movesCount} coups)
                  </span>
                </div>
                <span
                  className={`rounded border border-slate-700 px-2 py-0.5 text-[11px] font-bold ${
                    c.result === "win"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : c.result === "loss"
                      ? "bg-rose-500/15 text-rose-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {c.result === "win"
                    ? "A battu le Clone"
                    : c.result === "loss"
                    ? "Vaincu par le Clone"
                    : "Match nul"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
