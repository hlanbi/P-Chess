"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/SessionProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { StyleRadarChart } from "@/components/StyleRadarChart";
import type { StyleVector } from "@/types/chess";

const MIN_GAMES_FOR_CLONE = 3;

const DEMO_PROFILES: Array<{
  id: string;
  nameEn: string;
  nameFr: string;
  elo: number;
  openingLine: string;
  bookDist: Array<{ sanEn: string; sanFr: string; pct: number }>;
  style: StyleVector;
  quoteEn: string;
  quoteFr: string;
}> = [
  {
    id: "attacker",
    nameEn: "Archetype: The Romantic Attacker",
    nameFr: "Archétype : L'Attaquant Romantique",
    elo: 1680,
    openingLine: "1. e4 e5 2. f4 exf4 3. Nf3",
    bookDist: [
      { sanEn: "2. f4 (King's Gambit)", sanFr: "2. f4 (Gambit du Roi)", pct: 68 },
      { sanEn: "2. Nf3 (Italian Game)", sanFr: "2. Nf3 (Italienne)", pct: 32 },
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
    quoteEn:
      "Aggression index 88/100: I decline the queen trade and open the f-file.",
    quoteFr:
      "Indice d'agressivité à 88/100 : je refuse l'échange des Dames et j'ouvre la colonne f.",
  },
  {
    id: "fortress",
    nameEn: "Archetype: The Granite Fortress",
    nameFr: "Archétype : La Forteresse de Granit",
    elo: 1820,
    openingLine: "1. d4 d5 2. Bf4 Nf6 3. e3",
    bookDist: [
      { sanEn: "2. Bf4 (London System)", sanFr: "2. Bf4 (Système de Londres)", pct: 76 },
      { sanEn: "2. c4 (Queen's Gambit)", sanFr: "2. c4 (Gambit Dame)", pct: 24 },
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
    quoteEn:
      "Solidity 91/100: I simplify the center and exploit your doubled pawns in the endgame.",
    quoteFr:
      "Solidité 91/100 : je simplifie le centre et j'exploite tes pions doublés en finale.",
  },
];

export default function HomePage() {
  const { user, loading } = useSession();
  const { locale, tx } = useLanguage();
  const [demoIdx, setDemoIdx] = useState(0);
  const activeDemo = DEMO_PROFILES[demoIdx];

  const gamesCount = user?.gamesCount ?? 0;
  const progressPct = Math.min(
    100,
    Math.round((gamesCount / MIN_GAMES_FOR_CLONE) * 100)
  );
  const canGenerateClone = gamesCount >= MIN_GAMES_FOR_CLONE;
  const demoName = locale === "fr" ? activeDemo.nameFr : activeDemo.nameEn;
  const demoQuote = locale === "fr" ? activeDemo.quoteFr : activeDemo.quoteEn;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Left-aligned Hero + Live Product Demo Above the Fold */}
      <section className="rounded-xl border border-slate-800 bg-arena-900 p-6 sm:p-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-block rounded border border-slate-700 bg-arena-950 px-2.5 py-1 font-mono text-xs text-emerald-400">
              {tx("BEHAVIORAL CHESS CLONING ENGINE", "MOTEUR DE CLONAGE ÉCHIQUÉEN")}
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl leading-tight">
              {tx("Build your ", "Crée ton ")}
              <span className="text-emerald-400">
                {tx("chess AI double", "double d'échecs")}
              </span>
              {tx(
                ". Let your friends challenge it with a link.",
                ". Laisse tes amis l'affronter par lien."
              )}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              {tx(
                "Play three games against the engine or import your Chess.com, Lichess, or PGN games. P-Chess extracts your exact opening repertoire (OpeningTrie), 5-axis StyleVector, and human error profile to generate a bot that plays like you.",
                "Joue trois parties contre l'ordinateur ou importe tes PGN / parties Lichess et Chess.com. P-Chess extrait ton arbre d'ouvertures exact (OpeningTrie), ton vecteur comportemental sur 5 axes (StyleVector) et ton taux d'erreurs humaines pour générer un bot qui joue comme toi."
              )}
            </p>

            {/* Single Primary CTA */}
            <div className="pt-1 flex flex-wrap items-center gap-4">
              <Link
                href={canGenerateClone ? "/clone" : "/play"}
                className="inline-flex items-center gap-2 rounded-md bg-emerald-500 px-5 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400"
              >
                {canGenerateClone
                  ? tx("Open my AI Clone →", "Ouvrir mon Clone IA →")
                  : tx(
                      "Play a calibration game →",
                      "Jouer une partie de calibration →"
                    )}
              </Link>
              <Link
                href="/games"
                className="text-xs font-semibold text-slate-300 underline underline-offset-4 hover:text-white"
              >
                {tx(
                  `Or import Lichess / Chess.com / PGN games (${gamesCount}/${MIN_GAMES_FOR_CLONE} games ready)`,
                  `Ou importer des PGN / parties Lichess (${gamesCount}/${MIN_GAMES_FOR_CLONE} parties prêtes)`
                )}
              </Link>
            </div>

            {/* User Live Calibration Bar */}
            <div className="rounded-lg border border-slate-800 bg-arena-950 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  {loading
                    ? tx("Loading session...", "Chargement de la session...")
                    : tx(
                        `${user?.displayName ?? "Guest"}'s Calibration`,
                        `Calibration de ${user?.displayName ?? "Invité"}`
                      )}
                </span>
                <span className="font-mono text-emerald-400">
                  {gamesCount} / {MIN_GAMES_FOR_CLONE}{" "}
                  {tx("games minimum", "parties minimum")}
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
                  {tx("Current confidence:", "Confiance actuelle :")}{" "}
                  {Math.min(98, gamesCount * 20)}%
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
                {tx("INTERACTIVE ENGINE PREVIEW", "APERÇU INTERACTIF DU MOTEUR")}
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
                    {tx(`Profile #${idx + 1}`, `Profil #${idx + 1}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-12 items-center">
              <div className="sm:col-span-6 flex justify-center">
                <StyleRadarChart
                  styleVector={activeDemo.style}
                  primaryLabel={demoName}
                  size={230}
                />
              </div>

              <div className="sm:col-span-6 space-y-3 text-xs">
                <div>
                  <div className="font-bold text-white text-sm">{demoName}</div>
                  <div className="font-mono text-amber-400">
                    {tx("Estimated strength:", "Force estimée :")} ~
                    {activeDemo.elo} ELO • ACPL {activeDemo.style.acpl} cp
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-arena-900 p-3 space-y-1.5">
                  <div className="font-mono text-[10px] uppercase text-slate-400">
                    {tx(
                      "Opening Tree (OpeningTrie)",
                      "Arbre d'ouverture (OpeningTrie)"
                    )}
                  </div>
                  {activeDemo.bookDist.map((b) => (
                    <div key={b.sanEn} className="space-y-0.5">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-slate-200">
                          {locale === "fr" ? b.sanFr : b.sanEn}
                        </span>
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
                  &ldquo;{demoQuote}&rdquo;
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Structured Workflow Rows */}
      <section className="rounded-xl border border-slate-800 bg-arena-900 divide-y divide-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-emerald-400">
                01 / CALIBRATION
              </span>
              <h2 className="text-base font-bold text-white">
                {tx(
                  "AI Calibration Arena (unassisted, bias-free)",
                  "Arène contre l'ordinateur (sans biais d'assistance)"
                )}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              {tx(
                "Play against 5 AI levels. During the match, the eval bar and move feedback stay hidden to capture your authentic decisions. Full telemetry unlocks as soon as the game ends.",
                "Joue contre 5 niveaux d'IA. Pendant la partie, la barre d'évaluation et l'analyse des coups restent masquées pour capturer tes vraies décisions. Le rapport complet se débloque au mat."
              )}
            </p>
          </div>
          <Link
            href="/play"
            className="shrink-0 rounded-md border border-slate-700 bg-arena-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            {tx("Open Chessboard →", "Ouvrir l'échiquier →")}
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-emerald-400">
                {tx("02 / IMPORT & TELEMETRY", "02 / IMPORT & TÉLÉMÉTRIE")}
              </span>
              <h2 className="text-base font-bold text-white">
                {tx(
                  "Lichess / Chess.com Sync, PGN Import & 1-Click Style Packs",
                  "Import PGN, API Lichess / Chess.com ou Packs de calibration en 1 clic"
                )}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              {tx(
                "Feed your profile from Lichess, Chess.com, or raw PGNs, replay every move with comparative arrows, and fix your own mistakes in the Personal Blunder Trainer.",
                "Alimente ton profil en important tes propres PGN ou tes dernières parties publiques Lichess/Chess.com, puis inspecte chaque coup et corrige tes gaffes."
              )}
            </p>
          </div>
          <Link
            href="/games"
            className="shrink-0 rounded-md border border-slate-700 bg-arena-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            {tx(
              `Manage games (${gamesCount}) →`,
              `Gérer mes parties (${gamesCount}) →`
            )}
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-bold text-emerald-400">
                {tx("03 / CLONING & CHALLENGES", "03 / CLONAGE & DÉFI SOCIAL")}
              </span>
              <h2 className="text-base font-bold text-white">
                {tx(
                  "Clone Generation, Bot-vs-Bot Duels & Public /bot/[slug] Link",
                  "Génération du Clone, Sparring et Lien de Défi /bot/[slug]"
                )}
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              {tx(
                "Generate your AI Clone, test it in sparring or Bot-vs-Bot duels, and share your unique link with friends. After every match, challengers compare their 5D style radar against yours.",
                "Génère ton double IA, affronte-le en sparring et envoie ton lien unique à tes amis. À la fin de chaque défi, ton ami compare son polygone radar au tien et inscrit son score au tableau."
              )}
            </p>
          </div>
          <Link
            href="/clone"
            className="shrink-0 rounded-md border border-slate-700 bg-arena-950 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            {tx("Clone Lab →", "Laboratoire du Clone →")}
          </Link>
        </div>
      </section>
    </div>
  );
}
