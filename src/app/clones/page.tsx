"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { localizeArchetype, localizeBotName } from "@/lib/i18n";
import type { StyleVector } from "@/types/chess";

interface DirectoryBotItem {
  id: string;
  slug: string;
  botName: string;
  ownerDisplayName: string;
  archetype: string;
  archetypeSubtitle: string;
  bio: string;
  traits: string[];
  estimatedElo: number;
  gamesAnalyzed: number;
  confidence: number;
  styleVector: StyleVector;
  challengesCount: number;
  stats: {
    totalChallenges: number;
    challengerWins: number;
    botWins: number;
    draws: number;
    botWinRatePct: number | null;
  };
  updatedAt: string;
}

type SortKey = "elo" | "challenges" | "winrate" | "recent";

const STYLE_AXES: Array<{
  key: keyof Pick<
    StyleVector,
    "aggression" | "solidity" | "precision" | "complexity" | "speed"
  >;
  labelEn: string;
  labelFr: string;
}> = [
  { key: "aggression", labelEn: "AGG", labelFr: "AGR" },
  { key: "solidity", labelEn: "SOL", labelFr: "SOL" },
  { key: "precision", labelEn: "PRE", labelFr: "PRE" },
  { key: "complexity", labelEn: "CPX", labelFr: "CPX" },
  { key: "speed", labelEn: "SPD", labelFr: "CAD" },
];

export default function PublicClonesDirectoryPage() {
  const { locale, tx } = useLanguage();
  const [bots, setBots] = useState<DirectoryBotItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedArchetype, setSelectedArchetype] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("elo");

  useEffect(() => {
    let active = true;
    fetch("/api/bots?public=true", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok) {
          setErrorMsg(
            data.error ||
              tx(
                "Unable to load the public directory.",
                "Impossible de charger l'annuaire."
              )
          );
        } else {
          setBots(Array.isArray(data.publicBots) ? data.publicBots : []);
        }
      })
      .catch(() => {
        if (active) {
          setErrorMsg(
            tx(
              "Network error while loading the directory.",
              "Erreur réseau lors du chargement de l'annuaire."
            )
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tx]);

  const archetypes = useMemo(() => {
    const set = new Set<string>();
    for (const b of bots) {
      if (b.archetype) set.add(b.archetype);
    }
    return Array.from(set).sort();
  }, [bots]);

  const filteredBots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bots.filter((b) => {
      if (selectedArchetype !== "all" && b.archetype !== selectedArchetype) {
        return false;
      }
      if (!q) return true;
      const localizedArch = localizeArchetype(b.archetype, locale).toLowerCase();
      const localizedName = localizeBotName(b.botName, locale).toLowerCase();
      return (
        b.botName.toLowerCase().includes(q) ||
        localizedName.includes(q) ||
        b.ownerDisplayName.toLowerCase().includes(q) ||
        b.archetype.toLowerCase().includes(q) ||
        localizedArch.includes(q) ||
        b.slug.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "elo") return b.estimatedElo - a.estimatedElo;
      if (sortBy === "challenges") {
        return b.stats.totalChallenges - a.stats.totalChallenges;
      }
      if (sortBy === "winrate") {
        const wa = a.stats.botWinRatePct ?? -1;
        const wb = b.stats.botWinRatePct ?? -1;
        return wb - wa;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [bots, locale, searchQuery, selectedArchetype, sortBy]);

  const aggregateStats = useMemo(() => {
    const totalClones = bots.length;
    const totalChallenges = bots.reduce(
      (sum, b) => sum + (b.stats?.totalChallenges ?? 0),
      0
    );
    const avgElo =
      totalClones > 0
        ? Math.round(
            bots.reduce((sum, b) => sum + b.estimatedElo, 0) / totalClones
          )
        : 0;
    return { totalClones, totalChallenges, avgElo };
  }, [bots]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      {/* Header & Global Metrics */}
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white">
              {tx(
                "Public Clones Directory & Leaderboard",
                "Annuaire & Classement des Clones Publics"
              )}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              {tx(
                "Challenge behavioral chess twins published by the community and compare your StyleVector against theirs.",
                "Affronte les doubles comportementaux publiés par la communauté et compare ton StyleVector au leur."
              )}
            </p>
          </div>

          <Link
            href="/clone"
            className="rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            {tx("Calibrate & Publish My Clone →", "Calibrer & Publier mon Clone →")}
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-800 pt-5">
          <div className="rounded-lg border border-slate-800 bg-arena-950 px-4 py-3">
            <div className="font-mono text-xl font-bold text-white">
              {aggregateStats.totalClones}
            </div>
            <div className="text-[11px] text-slate-400">
              {tx("Public Clones", "Clones publics")}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-arena-950 px-4 py-3">
            <div className="font-mono text-xl font-bold text-emerald-400">
              {aggregateStats.totalChallenges}
            </div>
            <div className="text-[11px] text-slate-400">
              {tx("Recorded Challenges", "Défis homologués")}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-arena-950 px-4 py-3">
            <div className="font-mono text-xl font-bold text-amber-400">
              {aggregateStats.avgElo > 0 ? `~${aggregateStats.avgElo}` : "N/A"}
            </div>
            <div className="text-[11px] text-slate-400">
              {tx("Average ELO", "ELO moyen")}
            </div>
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tx(
              "Search a clone, creator, archetype, or slug...",
              "Rechercher un clone, un créateur, un archétype ou un slug..."
            )}
            className="flex-1 min-w-[240px] rounded-md border border-slate-700 bg-arena-950 px-3.5 py-2 text-xs text-white focus:border-emerald-600 focus:outline-none"
          />

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">
              {tx("Sort by:", "Trier par :")}
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 font-mono text-xs font-semibold text-emerald-300 focus:border-emerald-600 focus:outline-none"
            >
              <option value="elo">{tx("Estimated ELO", "ELO Estimé")}</option>
              <option value="challenges">
                {tx("Challenges Played", "Défis Joués")}
              </option>
              <option value="winrate">
                {tx("Clone Win Rate", "Taux Victoire Clone")}
              </option>
              <option value="recent">
                {tx("Recently Calibrated", "Récemment Calibrés")}
              </option>
            </select>
          </div>
        </div>

        {archetypes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedArchetype("all")}
              className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                selectedArchetype === "all"
                  ? "bg-emerald-500 text-slate-950"
                  : "border border-slate-700 bg-arena-950 text-slate-300 hover:text-white"
              }`}
            >
              {tx("All", "Tous")} ({bots.length})
            </button>
            {archetypes.map((arch) => (
              <button
                key={arch}
                type="button"
                onClick={() => setSelectedArchetype(arch)}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                  selectedArchetype === arch
                    ? "bg-amber-500 text-slate-950"
                    : "border border-slate-700 bg-arena-950 text-slate-300 hover:text-white"
                }`}
              >
                {localizeArchetype(arch, locale)}
              </button>
            ))}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-slate-700 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Clones Directory List */}
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-52 animate-pulse rounded-xl border border-slate-800 bg-arena-900"
            />
          ))}
        </div>
      ) : filteredBots.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-arena-900 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-white">
            {tx(
              "No public Clones match these criteria.",
              "Aucun Clone public ne correspond à ces critères."
            )}
          </p>
          <p className="text-xs text-slate-400">
            {tx(
              "Calibrate your first AI Clone on the My AI Clone page and enable public visibility to join the leaderboard.",
              "Calibre ton premier Clone IA sur la page Mon Clone IA et active sa visibilité publique pour ouvrir le classement."
            )}
          </p>
          <Link
            href="/clone"
            className="inline-block rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            {tx("Create my AI Clone", "Créer mon Clone IA")}
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredBots.map((bot, idx) => (
            <div
              key={bot.id}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-arena-900 p-5 space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-slate-700 bg-arena-950 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-300">
                        #{idx + 1}
                      </span>
                      <span className="rounded border border-slate-700 bg-arena-950 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
                        {localizeArchetype(bot.archetype, locale)}
                      </span>
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-white">
                      {localizeBotName(bot.botName, locale)}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {tx("Created by", "Créé par")} {bot.ownerDisplayName} •{" "}
                      {bot.gamesAnalyzed}{" "}
                      {tx("game(s)", "partie(s)")} •{" "}
                      {tx("Fidelity", "Fidélité")} {bot.confidence}%
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-arena-950 px-3 py-2 text-right">
                    <div className="font-mono text-base font-bold text-amber-400">
                      ~{bot.estimatedElo}
                    </div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      ELO
                    </div>
                  </div>
                </div>

                {bot.bio && locale === "fr" && (
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                    {bot.bio}
                  </p>
                )}

                {/* 5-Axis Compact DNA Bars */}
                <div className="grid grid-cols-5 gap-2 rounded-lg border border-slate-800 bg-arena-950 p-2.5">
                  {STYLE_AXES.map((axis) => {
                    const val = Math.max(
                      0,
                      Math.min(100, bot.styleVector?.[axis.key] ?? 50)
                    );
                    return (
                      <div key={axis.key} className="space-y-1">
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="text-slate-400">
                            {locale === "fr" ? axis.labelFr : axis.labelEn}
                          </span>
                          <span className="font-bold text-slate-200">{val}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${val}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-slate-400">
                    {tx("Challenges:", "Défis :")}{" "}
                    <strong className="text-white">
                      {bot.stats.totalChallenges}
                    </strong>
                  </span>
                  <span className="text-emerald-400">
                    {tx("W", "V")}:{bot.stats.botWins}
                  </span>
                  <span className="text-amber-400">
                    {tx("D", "N")}:{bot.stats.draws}
                  </span>
                  <span className="text-rose-400">
                    {tx("L", "D")}:{bot.stats.challengerWins}
                  </span>
                  {bot.stats.botWinRatePct !== null && (
                    <span className="rounded bg-arena-950 px-1.5 py-0.5 text-slate-300">
                      {bot.stats.botWinRatePct}% WR
                    </span>
                  )}
                </div>

                <Link
                  href={`/bot/${bot.slug}`}
                  className="rounded-md border border-slate-700 bg-arena-950 px-3.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-slate-800"
                >
                  {tx("Challenge this Clone →", "Défier ce Clone →")}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
