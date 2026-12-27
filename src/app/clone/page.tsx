"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { useSession } from "@/components/SessionProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { StyleRadarChart } from "@/components/StyleRadarChart";
import { OpeningTrieExplorer } from "@/components/OpeningTrieExplorer";
import { CloneDuelArena } from "@/components/CloneDuelArena";
import type { CloneMoveDecision } from "@/lib/clone-engine";
import {
  selectCloneMoveAsync,
  warmupStockfishEngine,
} from "@/lib/chess-worker-client";
import {
  extractOwnerNameFromBotName,
  localizeArchetype,
  localizeArchetypeSubtitle,
  localizeBotName,
  localizeCloneBio,
  localizeCloneDecisionCommentary,
  localizeCloneGreeting,
  localizeTrait,
} from "@/lib/i18n";
import type {
  OpeningTrie,
  PersonaConfig,
  PlayerColor,
  StyleVector,
} from "@/types/chess";

export interface BotProfileDTO {
  id: string;
  slug: string;
  botName: string;
  archetype: string;
  estimatedElo: number;
  gamesAnalyzed: number;
  confidence: number;
  styleVector: StyleVector;
  openingBook: OpeningTrie;
  personaConfig: PersonaConfig;
  isPublic: boolean;
  updatedAt: string;
  challenges: Array<{
    id: string;
    challengerName: string;
    challengerColor: string;
    result: string;
    movesCount: number;
    createdAt: string;
  }>;
}

export default function CloneLabPage() {
  const { refreshSession } = useSession();
  const { locale, tx } = useLanguage();

  const [bot, setBot] = useState<BotProfileDTO | null>(null);
  const [gamesCount, setGamesCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [arenaMode, setArenaMode] = useState<"sparring" | "duel">("sparring");

  const [sparringChess] = useState<Chess>(() => new Chess());
  const [sparringFen, setSparringFen] = useState<string>(sparringChess.fen());
  const [userColor, setUserColor] = useState<PlayerColor>("w");
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [legalSq, setLegalSq] = useState<Square[]>([]);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
    null
  );
  const [cloneThinking, setCloneThinking] = useState<boolean>(false);
  const [cloneDecision, setCloneDecision] = useState<CloneMoveDecision | null>(
    null
  );
  const [sparringBubble, setSparringBubble] = useState<string>("");

  useEffect(() => {
    warmupStockfishEngine();
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/bots", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setBot(data.bot ?? null);
        setGamesCount(data.gamesCount ?? 0);
        if (data.bot) {
          setSparringBubble(
            localizeCloneGreeting(
              data.bot.botName,
              data.bot.personaConfig,
              locale
            )
          );
        }
      })
      .catch((err) => {
        console.error("Failed to fetch bot:", err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [locale]);

  const handleGenerateOrUpdateClone = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/bots", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          data.error ||
            tx("Unable to generate the AI Clone", "Impossible de générer le clone")
        );
      } else if (data.bot) {
        setBot(data.bot);
        setSparringBubble(
          localizeCloneGreeting(
            data.bot.botName,
            data.bot.personaConfig,
            locale
          )
        );
        await refreshSession();
      }
    } catch {
      setErrorMsg(
        tx(
          "Network error while generating the AI Clone.",
          "Erreur réseau lors de la génération du Clone IA."
        )
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyShareLink = () => {
    if (!bot) return;
    const url = `${window.location.origin}/bot/${bot.slug}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleToggleVisibility = async () => {
    if (!bot) return;
    const nextPublic = !bot.isPublic;
    try {
      const res = await fetch("/api/bots", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: nextPublic }),
      });
      if (res.ok) {
        setBot((prev) => (prev ? { ...prev, isPublic: nextPublic } : null));
      }
    } catch {
      setErrorMsg(
        tx(
          "Unable to update clone visibility.",
          "Impossible de modifier la visibilité du clone."
        )
      );
    }
  };

  const triggerCloneSparringTurn = useCallback(
    (activeBot: BotProfileDTO) => {
      if (sparringChess.isGameOver() || sparringChess.turn() === userColor) {
        return;
      }
      setCloneThinking(true);

      const delayMs = Math.max(
        200,
        Math.round(680 - (activeBot.styleVector.speed ?? 60) * 4.5)
      );

      setTimeout(async () => {
        const ply = sparringChess.history().length + 1;
        const decision = await selectCloneMoveAsync(
          sparringChess.fen(),
          activeBot.styleVector,
          activeBot.openingBook,
          activeBot.personaConfig,
          ply,
          activeBot.estimatedElo
        );

        if (decision) {
          const m = sparringChess.move(decision.san);
          if (m) {
            setSparringFen(sparringChess.fen());
            setLastMove({ from: m.from, to: m.to });
            setCloneDecision(decision);
            setSparringBubble(
              localizeCloneDecisionCommentary(
                decision,
                extractOwnerNameFromBotName(activeBot.botName),
                activeBot.styleVector,
                locale
              )
            );
          }
        }
        setCloneThinking(false);
      }, delayMs);
    },
    [locale, sparringChess, userColor]
  );

  const resetSparring = (nextUserColor: PlayerColor) => {
    sparringChess.reset();
    setSparringFen(sparringChess.fen());
    setUserColor(nextUserColor);
    setSelectedSq(null);
    setLegalSq([]);
    setLastMove(null);
    setCloneDecision(null);

    if (bot) {
      setSparringBubble(
        localizeCloneGreeting(bot.botName, bot.personaConfig, locale)
      );
      if (nextUserColor === "b") {
        setTimeout(async () => {
          const decision = await selectCloneMoveAsync(
            sparringChess.fen(),
            bot.styleVector,
            bot.openingBook,
            bot.personaConfig,
            1,
            bot.estimatedElo
          );
          if (decision) {
            const m = sparringChess.move(decision.san);
            if (m) {
              setSparringFen(sparringChess.fen());
              setLastMove({ from: m.from, to: m.to });
              setCloneDecision(decision);
              setSparringBubble(
                localizeCloneDecisionCommentary(
                  decision,
                  extractOwnerNameFromBotName(bot.botName),
                  bot.styleVector,
                  locale
                )
              );
            }
          }
        }, 250);
      }
    }
  };

  const makeSparringUserMove = (
    from: Square,
    to: Square,
    piece?: string
  ): boolean => {
    if (
      !bot ||
      cloneThinking ||
      sparringChess.isGameOver() ||
      sparringChess.turn() !== userColor
    ) {
      return false;
    }

    const promoChar = piece?.[1]?.toLowerCase();
    const promotion: "q" | "r" | "n" | "b" =
      promoChar === "r" || promoChar === "n" || promoChar === "b"
        ? promoChar
        : "q";

    try {
      const m = sparringChess.move({ from, to, promotion });
      if (!m) return false;
      setSparringFen(sparringChess.fen());
      setSelectedSq(null);
      setLegalSq([]);
      setLastMove({ from: m.from, to: m.to });

      if (sparringChess.isCheckmate()) {
        setSparringBubble(
          locale === "fr"
            ? bot.personaConfig?.quotes?.defeat?.[0] ??
                "Bien joué ! Tu as battu ton propre clone."
            : "Well played! You beat your own AI Clone."
        );
      } else if (!sparringChess.isGameOver()) {
        triggerCloneSparringTurn(bot);
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleSparringSquareClick = (sq: Square) => {
    if (
      !bot ||
      cloneThinking ||
      sparringChess.isGameOver() ||
      sparringChess.turn() !== userColor
    ) {
      return;
    }

    if (selectedSq && legalSq.includes(sq)) {
      makeSparringUserMove(selectedSq, sq);
      return;
    }

    const piece = sparringChess.get(sq);
    if (piece && piece.color === userColor) {
      setSelectedSq(sq);
      const moves = sparringChess.moves({ square: sq, verbose: true });
      setLegalSq(moves.map((m) => m.to as Square));
    } else {
      setSelectedSq(null);
      setLegalSq([]);
    }
  };

  const customSquareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (lastMove) {
      styles[lastMove.from] = { backgroundColor: "rgba(16, 185, 129, 0.22)" };
      styles[lastMove.to] = { backgroundColor: "rgba(16, 185, 129, 0.35)" };
    }
    if (selectedSq) {
      styles[selectedSq] = { backgroundColor: "rgba(245, 158, 11, 0.4)" };
    }
    for (const sq of legalSq) {
      styles[sq] = {
        background:
          "radial-gradient(circle, rgba(16, 185, 129, 0.65) 22%, transparent 25%)",
      };
    }
    return styles;
  }, [lastMove, legalSq, selectedSq]);

  const openingPositionsCount = useMemo(() => {
    if (!bot?.openingBook) return 0;
    return Object.keys(bot.openingBook).length;
  }, [bot]);

  const handleExportCloneJson = () => {
    if (!bot) return;
    const payload = {
      schemaVersion: "1.0.0",
      exportedAt: new Date().toISOString(),
      botName: bot.botName,
      slug: bot.slug,
      archetype: bot.archetype,
      estimatedElo: bot.estimatedElo,
      confidence: bot.confidence,
      gamesAnalyzed: bot.gamesAnalyzed,
      styleVector: bot.styleVector,
      personaConfig: bot.personaConfig,
      openingBook: bot.openingBook,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p-chess-clone-${bot.slug}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-arena-900 p-6">
        <div>
          <h1 className="text-xl font-bold text-white">
            {tx(
              "AI Cloning Lab & Sparring",
              "Laboratoire de Clonage IA & Sparring"
            )}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {bot
              ? tx(
                  `Clone calibrated on ${bot.gamesAnalyzed} game(s) • Algorithmic confidence: ${bot.confidence}%`,
                  `Clone calibré sur ${bot.gamesAnalyzed} partie(s) • Confiance algorithmique : ${bot.confidence}%`
                )
              : tx(
                  `You have ${gamesCount} recorded game(s) ready for style modeling.`,
                  `Tu as ${gamesCount} partie(s) enregistrée(s) prêtes pour la modélisation.`
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={generating || gamesCount < 1}
            onClick={handleGenerateOrUpdateClone}
            className="rounded-md bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {generating
              ? tx("Synthesizing style...", "Synthèse statistique...")
              : bot
                ? tx(
                    `Recalibrate my Clone (${gamesCount} games)`,
                    `Recalibrer mon Clone (${gamesCount} parties)`
                  )
                : tx("Generate my AI Clone now", "Générer mon Clone IA maintenant")}
          </button>

          {bot && (
            <>
              <button
                type="button"
                onClick={handleExportCloneJson}
                className="rounded-md border border-slate-700 bg-arena-950 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
              >
                {tx("Export DNA (.json)", "Exporter ADN (.json)")}
              </button>
              <Link
                href={`/bot/${bot.slug}`}
                className="rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20"
              >
                {tx(
                  "Open Public Challenge Page →",
                  "Ouvrir la Page de Défi Public →"
                )}
              </Link>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="h-80 animate-pulse rounded-xl bg-arena-900 border border-slate-800" />
      ) : !bot ? (
        <div className="rounded-xl border border-slate-800 bg-arena-900 p-8 sm:p-10 text-center max-w-2xl mx-auto">
          <h2 className="text-xl font-bold text-white">
            {tx(
              "Ready to build your Chess AI Double?",
              "Prêt à générer ton Double d'Échecs ?"
            )}
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            {gamesCount >= 20
              ? tx(
                  `You have ${gamesCount} recorded games. Click "Generate my AI Clone now" to compute your OpeningTrie, OpeningSetupDNA, real ELO, and 5-axis StyleVector powered by Stockfish 19.`,
                  `Tu as ${gamesCount} parties enregistrées. Clique sur « Générer mon Clone IA maintenant » pour calculer ton OpeningTrie, ton OpeningSetupDNA, ton vrai ELO et ton StyleVector à 5 axes avec Stockfish 19.`
                )
              : gamesCount >= 1
                ? tx(
                    `You have ${gamesCount} game(s) ready. You can generate a Clone right now, or import 40–150 games from Lichess or Chess.com on Games & Import for faithful opening coverage with both White and Black.`,
                    `Tu as ${gamesCount} partie(s) prête(s). Tu peux générer ton Clone dès maintenant, ou importer 40 à 150 parties depuis Lichess ou Chess.com sur Parties & Import pour une couverture fidèle avec les Blancs et les Noirs.`
                  )
                : tx(
                    `You currently have 0 games. Import 40–150 of your Lichess or Chess.com games in 1 click on Games & Import (or play a game in AI Arena) to build your AI Clone.`,
                    `Tu as actuellement 0 partie. Importe 40 à 150 de tes parties Lichess ou Chess.com en 1 clic sur Parties & Import (ou joue dans l'Arène IA) pour créer ton Clone IA.`
                  )}
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {gamesCount >= 1 && (
              <button
                type="button"
                onClick={handleGenerateOrUpdateClone}
                disabled={generating}
                className="rounded-md bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                {tx(
                  `Generate my Clone with ${gamesCount} game(s)`,
                  `Générer mon Clone avec mes ${gamesCount} partie(s)`
                )}
              </button>
            )}
            <Link
              href="/games"
              className="rounded-md border border-slate-700 bg-arena-950 px-5 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600"
            >
              {tx(
                "Import a 1-Click Style Pack",
                "Importer un Pack de Parties en 1-Clic"
              )}
            </Link>
            <Link
              href="/play"
              className="rounded-md border border-slate-700 bg-arena-950 px-5 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600"
            >
              {tx("Play in the Arena", "Jouer dans l'Arène")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Left Column: Clone Identity Card, Radar Chart, Openings & Share Link */}
          <div className="lg:col-span-6 space-y-6">
            <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="inline-block rounded border border-slate-700 bg-arena-950 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                    {localizeArchetype(bot.personaConfig.archetypeTitle, locale)}
                  </span>
                  <h2 className="mt-2 text-2xl font-bold text-white">
                    {localizeBotName(bot.botName, locale)}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {localizeArchetypeSubtitle(
                      bot.personaConfig.archetypeSubtitle,
                      locale
                    )}
                  </p>
                </div>

                <div className="text-right rounded-lg border border-slate-800 bg-arena-950 px-4 py-2.5">
                  <div className="font-mono text-xl font-bold text-amber-400">
                    {bot.styleVector.behavioralDna?.measuredElo
                      ? `${bot.estimatedElo} ELO`
                      : `~${bot.estimatedElo} ELO`}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {bot.styleVector.behavioralDna?.measuredElo
                      ? tx("Real Rating (Stockfish 19)", "ELO Réel (Stockfish 19)")
                      : tx("Estimated Strength", "Force Estimée")}
                  </div>
                </div>
              </div>

              <p className="mt-4 text-xs sm:text-sm text-slate-300 leading-relaxed rounded-lg bg-arena-950 p-3.5 border border-slate-800">
                {localizeCloneBio(bot, locale)}
              </p>

              {/* Share Link Box */}
              <div className="mt-5 rounded-lg border border-slate-800 bg-arena-950 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-300">
                      {tx(
                        "Public Challenge Link for Friends",
                        "Lien de Défi Public pour tes Amis"
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleVisibility}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                        bot.isPublic
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                          : "bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700"
                      }`}
                    >
                      {bot.isPublic
                        ? tx("PUBLIC (Active)", "PUBLIC (Actif)")
                        : tx("PRIVATE (Hidden)", "PRIVÉ (Masqué)")}
                    </button>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    {openingPositionsCount}{" "}
                    {tx(
                      "memorized opening positions",
                      "positions d'ouverture mémorisées"
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`/bot/${bot.slug}`}
                    className="flex-1 rounded-md border border-slate-800 bg-arena-900 px-3 py-2 font-mono text-xs text-slate-200 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    {copiedLink
                      ? tx("Copied!", "Copié !")
                      : tx("Copy link", "Copier le lien")}
                  </button>
                </div>
              </div>

              {/* 5-Axis Style Radar Chart */}
              <div className="mt-6 flex flex-col items-center border-t border-slate-800 pt-6">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  {tx(
                    "Behavioral Footprint (5-Axis StyleVector)",
                    "Empreinte Comportementale (StyleVector 5 Axes)"
                  )}
                </h3>
                <StyleRadarChart
                  styleVector={bot.styleVector}
                  primaryLabel={localizeBotName(bot.botName, locale)}
                />
              </div>

              {/* Behavioral Traits */}
              <div className="mt-4 flex flex-wrap gap-2 justify-center">
                {(bot.personaConfig?.traits ?? []).map((trait) => (
                  <span
                    key={trait}
                    className="rounded border border-slate-800 bg-arena-950 px-3 py-1 text-xs font-medium text-slate-300"
                  >
                    • {localizeTrait(trait, locale)}
                  </span>
                ))}
              </div>

              {/* Clone Engine v2: Measured Behavioral DNA & Repertoire Coverage */}
              {bot.styleVector.behavioralDna && (
                <div className="mt-5 rounded-lg border border-slate-800 bg-arena-950 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      {tx(
                        "Clone Engine v3 • Stockfish 19 + Repertoire",
                        "Clone Engine v3 • Stockfish 19 + Répertoire"
                      )}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      {tx("LOO Opening Match:", "Fidélité Ouverture (LOO) :")}{" "}
                      <strong className="text-emerald-400">
                        {bot.styleVector.behavioralDna.openingFidelityPct}%
                      </strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono text-[11px]">
                    <div className="rounded border border-slate-800 bg-arena-900 p-2">
                      <div className="text-white font-bold">
                        {bot.styleVector.behavioralDna.whiteGamesCount}W /{" "}
                        {bot.styleVector.behavioralDna.blackGamesCount}B
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {tx("Color split", "Blancs / Noirs")}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-arena-900 p-2">
                      <div className="text-emerald-300 font-bold">
                        {bot.styleVector.behavioralDna.kingsideCastlePct}% /{" "}
                        {bot.styleVector.behavioralDna.queensideCastlePct}%
                      </div>
                      <div className="text-[10px] text-slate-400">
                        O-O / O-O-O
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-arena-900 p-2">
                      <div className="text-sky-300 font-bold">
                        {bot.styleVector.behavioralDna.fianchettoPct}%
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Fianchetto
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-arena-900 p-2">
                      <div className="text-amber-300 font-bold">
                        {bot.styleVector.behavioralDna.queenTradePct}%
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {tx("Early Q-Trade", "Échange Dames")}
                      </div>
                    </div>
                  </div>

                  {/* Signature Opening Moves by Color */}
                  <div className="grid sm:grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
                    <div className="rounded border border-slate-800/80 bg-arena-900/60 px-2.5 py-2">
                      <div className="text-[10px] text-slate-400 mb-1">
                        {tx("White 1st move", "1er coup Blancs")}
                      </div>
                      <div className="text-slate-200 font-semibold">
                        {bot.styleVector.behavioralDna.whiteFirstMoves.length > 0
                          ? bot.styleVector.behavioralDna.whiteFirstMoves
                              .slice(0, 2)
                              .map((m) => `1.${m.san} (${m.pct}%)`)
                              .join(" · ")
                          : "N/A"}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800/80 bg-arena-900/60 px-2.5 py-2">
                      <div className="text-[10px] text-slate-400 mb-1">
                        {tx("Black vs 1.e4", "Noirs vs 1.e4")}
                      </div>
                      <div className="text-slate-200 font-semibold">
                        {bot.styleVector.behavioralDna.blackVsE4.length > 0
                          ? bot.styleVector.behavioralDna.blackVsE4
                              .slice(0, 2)
                              .map((m) => `${m.san} (${m.pct}%)`)
                              .join(" · ")
                          : "N/A"}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800/80 bg-arena-900/60 px-2.5 py-2">
                      <div className="text-[10px] text-slate-400 mb-1">
                        {tx("Black vs 1.d4", "Noirs vs 1.d4")}
                      </div>
                      <div className="text-slate-200 font-semibold">
                        {bot.styleVector.behavioralDna.blackVsD4.length > 0
                          ? bot.styleVector.behavioralDna.blackVsD4
                              .slice(0, 2)
                              .map((m) => `${m.san} (${m.pct}%)`)
                              .join(" · ")
                          : "N/A"}
                      </div>
                    </div>
                  </div>

                  {(bot.styleVector.behavioralDna.whiteGamesCount < 5 ||
                    bot.styleVector.behavioralDna.blackGamesCount < 5) && (
                    <p className="text-[11px] text-amber-300/90">
                      {tx(
                        "Tip: Import 40–150 games from Lichess or Chess.com on Games & Import for deep opening coverage with both White and Black.",
                        "Conseil : Importe 40 à 150 parties depuis Lichess ou Chess.com sur Parties & Import pour une couverture fidèle avec les Blancs et les Noirs."
                      )}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Interactive OpeningTrie Explorer & Favorite Openings */}
            <OpeningTrieExplorer
              openingBook={bot.openingBook}
              favoriteOpenings={bot.personaConfig?.favoriteOpenings ?? []}
            />
          </div>

          {/* Right Column: Live Sparring Arena OR Bot-vs-Bot Duel Arena */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex rounded-lg border border-slate-800 bg-arena-900 p-1">
              <button
                type="button"
                onClick={() => setArenaMode("sparring")}
                className={`flex-1 rounded-md py-2 text-xs font-bold transition-colors ${
                  arenaMode === "sparring"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tx(
                  "Sparring: Play my Clone",
                  "Sparring : Affronter mon Clone"
                )}
              </button>
              <button
                type="button"
                onClick={() => setArenaMode("duel")}
                className={`flex-1 rounded-md py-2 text-xs font-bold transition-colors ${
                  arenaMode === "duel"
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tx(
                  "Clone Duel: Bot vs Bot & 5D Radar",
                  "Duel de Clones : IA vs IA & Radar 5D"
                )}
              </button>
            </div>

            {arenaMode === "duel" ? (
              <CloneDuelArena userBot={bot} />
            ) : (
            <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-white">
                    {tx(
                      "Sparring: Face Your Own Clone",
                      "Sparring : Affronte ton Propre Clone"
                    )}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {tx(
                      "Test its opening reactions and personality engine before sharing the link.",
                      "Teste ses réactions d'ouverture et son moteur de personnalité avant de partager le lien."
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => resetSparring("w")}
                    className={`rounded px-2.5 py-1 text-xs font-semibold ${
                      userColor === "w"
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-arena-950 text-slate-400 border border-slate-800"
                    }`}
                  >
                    {tx("Play White", "Jouer Blancs")}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetSparring("b")}
                    className={`rounded px-2.5 py-1 text-xs font-semibold ${
                      userColor === "b"
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-arena-950 text-slate-400 border border-slate-800"
                    }`}
                  >
                    {tx("Play Black", "Jouer Noirs")}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetSparring(userColor)}
                    className="rounded border border-slate-700 bg-arena-950 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                  >
                    Reset
                  </button>
                </div>
              </div>

              {/* Persona Speech Bubble */}
              <div className="mt-4 rounded-lg border border-slate-800 bg-arena-950 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300">
                    {localizeBotName(bot.botName, locale)} (
                    {localizeArchetype(bot.personaConfig.archetypeTitle, locale)})
                  </span>
                  {cloneDecision && (
                    <span className="rounded border border-slate-700 bg-arena-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                      {cloneDecision.source === "opening_book"
                        ? tx(
                            `Opening memory (${cloneDecision.bookFrequencyPct}%)`,
                            `Mémoire d'ouverture (${cloneDecision.bookFrequencyPct}%)`
                          )
                        : cloneDecision.source === "opening_setup"
                          ? tx(
                              `Opening Setup DNA (${cloneDecision.setupFrequencyPct}%)`,
                              `Schéma d'ouverture (${cloneDecision.setupFrequencyPct}%)`
                            )
                          : cloneDecision.source === "human_imprecision"
                            ? tx(
                                "Calibrated human slip",
                                "Imprécision humaine calibrée"
                              )
                            : cloneDecision.engine === "stockfish19"
                              ? "Stockfish 19 • StyleVector"
                              : "StyleVector Multi-PV"}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs sm:text-sm italic text-slate-200">
                  &ldquo;{sparringBubble}&rdquo;
                </p>
              </div>

              {/* Sparring Board */}
              <div className="mt-4 max-w-[460px] mx-auto overflow-hidden rounded-xl border border-slate-800">
                <Chessboard
                  id="CloneSparringBoard"
                  position={sparringFen}
                  boardOrientation={userColor === "w" ? "white" : "black"}
                  onPieceDrop={(s, t, piece) =>
                    makeSparringUserMove(s as Square, t as Square, piece)
                  }
                  onSquareClick={(sq) => handleSparringSquareClick(sq as Square)}
                  customSquareStyles={customSquareStyles}
                  customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
                  customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
                  animationDuration={75}
                />
              </div>

              {/* Recent Friend Challenges Preview */}
              <div className="mt-6 border-t border-slate-800 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-300">
                    {tx(
                      `Recent friend challenges (${(bot.challenges ?? []).length})`,
                      `Derniers défis de tes amis (${(bot.challenges ?? []).length})`
                    )}
                  </span>
                  <Link
                    href={`/bot/${bot.slug}`}
                    className="text-xs font-semibold text-emerald-400 hover:underline"
                  >
                    {tx("View public page →", "Voir la page publique →")}
                  </Link>
                </div>

                {(bot.challenges ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {tx(
                      "No friend has challenged your Clone yet. Copy your link ",
                      "Aucun ami n'a encore relevé le défi. Copie ton lien "
                    )}
                    <code className="text-emerald-300">/bot/{bot.slug}</code>
                    {tx(" and send it over.", " et envoie-le.")}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {(bot.challenges ?? []).slice(0, 4).map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between rounded-lg bg-arena-950 px-3 py-2 text-xs border border-slate-800"
                      >
                        <span className="font-semibold text-white">
                          {ch.challengerName}
                        </span>
                        <span
                          className={`font-mono font-bold ${
                            ch.result === "win"
                              ? "text-emerald-400"
                              : ch.result === "loss"
                              ? "text-rose-400"
                              : "text-amber-400"
                          }`}
                        >
                          {ch.result === "win"
                            ? tx("Beat your Clone", "A battu ton clone")
                            : ch.result === "loss"
                              ? tx("Beaten by your Clone", "Battu par ton clone")
                              : tx("Draw", "Match nul")}{" "}
                          ({ch.movesCount} {tx("moves", "coups")})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
