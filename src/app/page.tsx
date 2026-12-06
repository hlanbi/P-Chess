"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/SessionProvider";
import { StyleRadarChart } from "@/components/StyleRadarChart";
import type { StyleVector } from "@/types/chess";

const MIN_GAMES_FOR_CLONE = 3;

const DEMO_PROFILES: Array<{
  id: string;
  name: string;
  elo: number;
  openingLine: string;
  bookDist: Array<{ san: string; pct: number; label: string }>;
  style: StyleVector;
  sampleQuote: string;
}> = [
  {
    id: "attacker",
    name: "Archétype : L'Attaquant Romantique",
    elo: 1680,
    openingLine: "1. e4 e5 2. f4 exf4 3. Nf3",
    bookDist: [
      { san: "2. f4 (Gambit du Roi)", pct: 68, label: "Sacrifice de pion d'aile" },
      { san: "2. Nf3 (Italienne)", pct: 32, label: "Attaque rapide sur f7" },
    ],
    style: {
      aggression: 88,
      solidity: 44,
      precision: 74,
      complexity: 85,
      speed: 79,
      acpl: 34,
      blunderRate: 0.08,
      inaccuracyRate: 0.14,
      bestPhase: "middlegame",
    },
    sampleQuote:
      "Indice d'agressivité à 88/100 : je refuse l'échange des Dames et j'ouvre la colonne f.",
  },
  {
    id: "fortress",
    name: "Archétype : La Forteresse de Granit",
    elo: 1820,
    openingLine: "1. d4 d5 2. Bf4 Nf6 3. e3",
    bookDist: [
      { san: "2. Bf4 (Système de Londres)", pct: 76, label: "Structure pyramidale c3-d4-e3" },
      { san: "2. c4 (Gambit Dame)", pct: 24, label: "Contrôle central classique" },
    ],
    style: {
      aggression: 38,
      solidity: 91,
      precision: 84,
      complexity: 36,
      speed: 52,
      acpl: 21,
      blunderRate: 0.03,
      inaccuracyRate: 0.09,
      bestPhase: "endgame",
    },
    sampleQuote:
      "Solidité 91/100 : je simplifie le centre et j'exploite tes pions doublés en finale.",
  },
];

export default function HomePage() {
  const { user, loading } = useSession();
  const [demoIdx, setDemoIdx] = useState(0);
  const activeDemo = DEMO_PROFILES[demoIdx];

  const gamesCount = user?.gamesCount ?? 0;
  const progressPct = Math.min(
    100,
    Math.round((gamesCount / MIN_GAMES_FOR_CLONE) * 100)
  );
  const canGenerateClone = gamesCount >= MIN_GAMES_FOR_CLONE;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Left-aligned Hero + Live Product Demo Above the Fold */}
      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 sm:p-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-block rounded border border-slate-700 bg-arena-950 px-2.5 py-1 font-mono text-xs text-emerald-400">
              MOTEUR DE CLONAGE ÉCHIQUÉEN
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl leading-tight">
              Crée ton <span className="text-emerald-400">double d&apos;échecs</span>.
              Laisse tes amis l&apos;affronter par lien.
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Joue trois parties contre l&apos;ordinateur ou importe tes PGN. P-Chess
              extrait ton arbre d&apos;ouvertures exact (`OpeningTrie`), ton vecteur
              comportemental sur 5 axes (`StyleVector`) et ton taux d&apos;erreurs
              humaines pour générer un bot qui joue comme toi.
            </p>

            {/* Single Primary CTA */}
            <div className="pt-1 flex flex-wrap items-center gap-4">
              <Link
                href={canGenerateClone ? "/clone" : "/play"}
                className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                {canGenerateClone
                  ? "Ouvrir mon Clone IA →"
                  : "Jouer une partie de calibration →"}
              </Link>
              <Link
                href="/games"
                className="text-xs font-semibold text-slate-300 underline underline-offset-4 hover:text-white"
              >
                Ou importer des PGN / parties Lichess ({gamesCount}/
                {MIN_GAMES_FOR_CLONE} parties prêtes)
              </Link>
            </div>

            {/* User Live Calibration Bar */}
            <div className="rounded-lg border border-slate-800 bg-arena-950 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  {loading
                    ? "Chargement de la session..."
                    : `Calibration de ${user?.displayName ?? "Invité"}`}
                </span>
                <span className="font-mono text-emerald-400">
                  {gamesCount} / {MIN_GAMES_FOR_CLONE} parties minimum
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Confiance actuelle : {Math.min(98, gamesCount * 20)}%
                </span>
                {user?.botSlug && (
                  <Link
                    href={`/bot/${user.botSlug}`}
                    className="font-mono text-amber-400 hover:underline"
                  >
                    /bot/{user.botSlug}
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Live Demo of the Clone Engine */}
          <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-arena-950 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <span className="font-mono text-xs font-bold text-slate-300">
                APERÇU INTERACTIF DU MOTEUR
              </span>
              <div className="flex gap-1.5">
                {DEMO_PROFILES.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setDemoIdx(idx)}
                    className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                      demoIdx === idx
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-arena-900 text-slate-400 border border-slate-800 hover:text-white"
                    }`}
                  >
                    Profil #{idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-12 items-center">
              <div className="sm:col-span-6 flex justify-center">
                <StyleRadarChart
                  styleVector={activeDemo.style}
                  primaryLabel={activeDemo.name}
                  size={230}
                />
              </div>

              <div className="sm:col-span-6 space-y-3 text-xs">
                <div>
                  <div className="font-bold text-white text-sm">
                    {activeDemo.name}
                  </div>
                  <div className="font-mono text-amber-400">
                    Force estimée : ~{activeDemo.elo} ELO • ACPL {activeDemo.style.acpl} cp
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-arena-900 p-3 space-y-1.5">
                  <div className="font-mono text-[10px] uppercase text-slate-400">
                    Arbre d&apos;ouverture (OpeningTrie)
                  </div>
                  {activeDemo.bookDist.map((b) => (
                    <div key={b.san} className="space-y-0.5">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-slate-200">{b.san}</span>
                        <span className="text-emerald-400">{b.pct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded bg-slate-800">
                        <div
                          className="h-full rounded bg-emerald-500"
                          style={{ width: `${b.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-slate-800 bg-arena-900 p-3 italic text-slate-300">
                  « {activeDemo.sampleQuote} »
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Structured Workflow Rows (Replaces 3-card cliché) */}
      <section className="rounded-xl border border-slate-800 bg-arena-900 divide-y divide-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-emerald-400">
                01 / CALIBRATION
              </span>
              <h2 className="text-base font-bold text-white">
                Arène contre l&apos;ordinateur (sans biais d&apos;assistance)
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              Joue contre 5 niveaux d&apos;IA. Pendant la partie, la barre
              d&apos;évaluation et l&apos;analyse des coups restent masquées pour
              capturer tes vraies décisions. Le rapport complet se débloque au mat.
            </p>
          </div>
          <Link
            href="/play"
            className="shrink-0 rounded-md border border-slate-700 bg-arena-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            Ouvrir l&apos;échiquier →
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-emerald-400">
                02 / IMPORT &amp; TÉLÉMÉTRIE
              </span>
              <h2 className="text-base font-bold text-white">
                Import PGN, API Lichess ou Packs de calibration en 1 clic
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              Alimente ton profil en important tes propres PGN ou tes dernières
              parties publiques Lichess, puis inspecte chaque coup (`Théorie`,
              `Meilleur`, `Imprécision`, `Gaffe`) sur l&apos;échiquier de relecture.
            </p>
          </div>
          <Link
            href="/games"
            className="shrink-0 rounded-md border border-slate-700 bg-arena-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            Gérer mes parties ({gamesCount}) →
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-emerald-400">
                03 / CLONAGE &amp; DÉFI SOCIAL
              </span>
              <h2 className="text-base font-bold text-white">
                Génération du Clone, Sparring et Lien de Défi `/bot/[slug]`
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              Génère ton double IA, affronte-le en sparring et envoie ton lien
              unique à tes amis. À la fin de chaque défi, ton ami compare son
              polygone radar au tien et inscrit son score au tableau.
            </p>
          </div>
          <Link
            href="/clone"
            className="shrink-0 rounded-md border border-slate-700 bg-arena-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            Laboratoire du Clone →
          </Link>
        </div>
      </section>
    </div>
  );
}
