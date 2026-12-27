"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { StyleRadarChart } from "@/components/StyleRadarChart";
import { useLanguage } from "@/components/LanguageProvider";
import { selectCloneMoveAsync } from "@/lib/chess-worker-client";
import { importedCloneDnaSchema } from "@/lib/validations";
import {
  extractOwnerNameFromBotName,
  localizeArchetype,
  localizeBotName,
  localizeCloneDecisionCommentary,
} from "@/lib/i18n";
import type {
  OpeningTrie,
  PersonaConfig,
  PlayerColor,
  StyleVector,
} from "@/types/chess";

interface PublicCloneGalleryItem {
  id: string;
  slug: string;
  botName: string;
  ownerDisplayName: string;
  archetype: string;
  estimatedElo: number;
  challengesCount: number;
}

export interface DuelCompetitorProfile {
  id: string;
  botName: string;
  archetype: string;
  estimatedElo: number;
  styleVector: StyleVector;
  openingBook: OpeningTrie;
  personaConfig: PersonaConfig;
}

const LEGEND_COMPETITORS: DuelCompetitorProfile[] = [
  {
    id: "legend_tal",
    botName: "Clone de Mikhail Tal",
    archetype: "L'Attaquant Romantique",
    estimatedElo: 2240,
    styleVector: {
      aggression: 95,
      solidity: 45,
      precision: 82,
      complexity: 94,
      speed: 85,
      acpl: 26,
      blunderRate: 0.04,
      inaccuracyRate: 0.1,
      bestPhase: "middlegame",
    },
    openingBook: {
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -": { e4: 8, d4: 1 },
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": { c5: 7, e5: 2 },
      "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": {
        f4: 5,
        Nf3: 4,
      },
    },
    personaConfig: {
      archetypeId: "romantic_attacker",
      archetypeTitle: "L'Attaquant Romantique",
      archetypeSubtitle: "Sacrifices intuitifs et chaos tactique permanent",
      badgeColor: "rose",
      bio: "Le Magicien de Riga : privilégie l'initiative et les colonnes ouvertes au matériel.",
      traits: ["Chasseur de Roi", "Chaos tactique"],
      favoriteOpenings: [],
      quotes: {
        greeting: ["Il existe deux types de sacrifices : ceux qui sont corrects, et les miens."],
        inBook: ["Ouverture ambitieuse de Riga !"],
        aggressiveMove: ["J'ouvre la position, calculons dans la tempête !"],
        solidMove: ["Un coup calme avant l'orage tactique."],
        capture: ["Prise directe pour ouvrir les lignes !"],
        check: ["Échec au Roi ! La chasse commence."],
        blunderPlayed: ["Un sacrifice spéculatif un peu trop audacieux !"],
        opponentBlunder: ["Une faille tactique dans ta défense !"],
        victory: ["L'attaque romantique triomphe !"],
        defeat: ["Belle défense de sang-froid !"],
      },
    },
  },
  {
    id: "legend_karpov",
    botName: "Clone d'Anatoly Karpov",
    archetype: "Le Boa Positionnel",
    estimatedElo: 2280,
    styleVector: {
      aggression: 42,
      solidity: 96,
      precision: 91,
      complexity: 48,
      speed: 68,
      acpl: 15,
      blunderRate: 0.02,
      inaccuracyRate: 0.06,
      bestPhase: "endgame",
    },
    openingBook: {
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -": { d4: 6, c4: 4 },
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": { c6: 8, e5: 3 },
      "rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -": { d4: 8 },
    },
    personaConfig: {
      archetypeId: "boa_constrictor",
      archetypeTitle: "Le Boa Positionnel",
      archetypeSubtitle: "Prophylaxie totale et étouffement sans risque",
      badgeColor: "sky",
      bio: "Style de restriction pure : neutralise chaque contre-jeu adverse avant de convertir en finale.",
      traits: ["Muraille Positionnelle", "Chirurgical en finale"],
      favoriteOpenings: [],
      quotes: {
        greeting: ["Voyons si ton style résiste à la prophylaxie."],
        inBook: ["Défense Caro-Kann et structure solide."],
        aggressiveMove: ["Une avancée mesurée pour fixer tes faiblesses."],
        solidMove: ["Prophylaxie : j'empêche ton idée avant même qu'elle ne naisse."],
        capture: ["Simplification favorable vers la finale."],
        check: ["Échec intermédiaire précis."],
        blunderPlayed: ["Rare imprécision positionnelle de ma part."],
        opponentBlunder: ["Cette case faible est désormais sous mon contrôle."],
        victory: ["L'étau positionnel s'est refermé."],
        defeat: ["Tu as réussi à briser le blocus, bravo."],
      },
    },
  },
  {
    id: "legend_carlsen",
    botName: "Clone de Magnus Carlsen",
    archetype: "Le Sniper Tactique",
    estimatedElo: 2350,
    styleVector: {
      aggression: 72,
      solidity: 88,
      precision: 95,
      complexity: 76,
      speed: 92,
      acpl: 12,
      blunderRate: 0.02,
      inaccuracyRate: 0.05,
      bestPhase: "endgame",
    },
    openingBook: {
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -": {
        e4: 5,
        d4: 4,
        Nf3: 3,
      },
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": { e5: 6, c5: 5 },
    },
    personaConfig: {
      archetypeId: "tactical_sniper",
      archetypeTitle: "Le Sniper Tactique",
      archetypeSubtitle: "Pression constante dans toutes les phases du jeu",
      badgeColor: "emerald",
      bio: "Style universel moderne : pression psychologique, cadence rapide et précision chirurgicale.",
      traits: ["Équilibre Attaque / Défense", "Exécution ultra-rapide"],
      favoriteOpenings: [],
      quotes: {
        greeting: ["Voyons ce que vaut ton clone sous pression continue."],
        inBook: ["Variante flexible pour sortir des sentiers battus."],
        aggressiveMove: ["Pression directe pour te forcer à calculer."],
        solidMove: ["Maintien de la tension sans rien concéder."],
        capture: ["Prise pragmatique."],
        check: ["Échec ! Pas de répit."],
        blunderPlayed: ["Un coup joué un peu vite au feeling."],
        opponentBlunder: ["Imprécision immédiatement exploitée."],
        victory: ["Conversion propre en fin de match."],
        defeat: ["Superbe partie de ton clone !"],
      },
    },
  },
];

interface DuelLogEntry {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  botName: string;
  san: string;
  source: string;
  commentary: string;
}

interface CloneDuelArenaProps {
  userBot: DuelCompetitorProfile;
}

export function CloneDuelArena({ userBot }: CloneDuelArenaProps) {
  const { locale, tx } = useLanguage();
  const [selectedPresetId, setSelectedPresetId] = useState<string>("legend_tal");
  const [opponentBot, setOpponentBot] = useState<DuelCompetitorProfile>(
    LEGEND_COMPETITORS[0]
  );
  const [customSlugInput, setCustomSlugInput] = useState<string>("");
  const [loadingSlug, setLoadingSlug] = useState<boolean>(false);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [publicGallery, setPublicGallery] = useState<PublicCloneGalleryItem[]>(
    []
  );

  const [userBotColor, setUserBotColor] = useState<PlayerColor>("w");
  const [duelChess] = useState<Chess>(() => new Chess());
  const [duelFen, setDuelFen] = useState<string>(duelChess.fen());
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
    null
  );
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const [stepComputing, setStepComputing] = useState<boolean>(false);
  const [duelLogs, setDuelLogs] = useState<DuelLogEntry[]>([]);
  const [duelStatus, setDuelStatus] = useState<string>("");

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/bots?public=true", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.publicBots && Array.isArray(data.publicBots)) {
          setPublicGallery(data.publicBots);
        }
      })
      .catch(() => {
        // Ignore network error for gallery preview
      });
    return () => {
      active = false;
    };
  }, []);

  const resetDuel = useCallback(
    (nextColor: PlayerColor = userBotColor) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsAutoPlaying(false);
      setStepComputing(false);
      duelChess.reset();
      setDuelFen(duelChess.fen());
      setUserBotColor(nextColor);
      setLastMove(null);
      setDuelLogs([]);
      setDuelStatus(
        `Duel prêt : ${userBot.botName} (${nextColor === "w" ? "Blancs" : "Noirs"}) vs ${opponentBot.botName}.`
      );
    },
    [duelChess, opponentBot.botName, userBot.botName, userBotColor]
  );

  const handleSelectPreset = (id: string) => {
    setSelectedPresetId(id);
    setSlugError(null);
    const found = LEGEND_COMPETITORS.find((c) => c.id === id);
    if (found) {
      setOpponentBot(found);
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsAutoPlaying(false);
      duelChess.reset();
      setDuelFen(duelChess.fen());
      setLastMove(null);
      setDuelLogs([]);
      setDuelStatus(
        tx(
          `Opponent selected: ${localizeBotName(found.botName, "en")} (~${found.estimatedElo} ELO).`,
          `Adversaire sélectionné : ${found.botName} (~${found.estimatedElo} ELO).`
        )
      );
    }
  };

  const loadOpponentBySlug = async (rawSlug: string) => {
    const cleaned = rawSlug
      .trim()
      .replace(/^.*\/bot\//, "")
      .replace(/[^a-zA-Z0-9_-]/g, "");
    if (!cleaned) return;

    setLoadingSlug(true);
    setSlugError(null);
    try {
      const res = await fetch(`/api/bots/${encodeURIComponent(cleaned)}`);
      const data = await res.json();
      if (!res.ok || !data.bot) {
        setSlugError(
          data.error ||
            tx("Clone not found for this slug.", "Clone introuvable pour ce slug.")
        );
      } else {
        const b = data.bot;
        const loaded: DuelCompetitorProfile = {
          id: b.id,
          botName: b.botName,
          archetype: b.archetype,
          estimatedElo: b.estimatedElo,
          styleVector: b.styleVector,
          openingBook: b.openingBook,
          personaConfig: b.personaConfig,
        };
        setSelectedPresetId(`slug_${b.slug}`);
        setOpponentBot(loaded);
        if (timerRef.current) clearTimeout(timerRef.current);
        setIsAutoPlaying(false);
        duelChess.reset();
        setDuelFen(duelChess.fen());
        setLastMove(null);
        setDuelLogs([]);
        setDuelStatus(
          tx(
            `Opponent Clone loaded: ${localizeBotName(loaded.botName, "en")} (~${loaded.estimatedElo} ELO).`,
            `Clone adverse chargé : ${loaded.botName} (~${loaded.estimatedElo} ELO).`
          )
        );
      }
    } catch {
      setSlugError(
        tx(
          "Network error while loading the opponent Clone.",
          "Erreur réseau lors du chargement du clone adverse."
        )
      );
    } finally {
      setLoadingSlug(false);
    }
  };

  const handleLoadFriendSlug = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadOpponentBySlug(customSlugInput);
  };

  const handleImportDnaJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 512 * 1024) {
      setSlugError(
        tx("DNA file is too large (max 512 KB).", "Fichier ADN trop volumineux (max 512 Ko).")
      );
      return;
    }

    setSlugError(null);
    try {
      const text = await file.text();
      const rawJson = JSON.parse(text);
      const parsed = importedCloneDnaSchema.safeParse(rawJson);
      if (!parsed.success) {
        setSlugError(
          tx(
            "Invalid DNA (.json) format: make sure it was exported from P-Chess.",
            "Format ADN (.json) invalide : vérifie qu'il provient bien d'un export P-Chess."
          )
        );
        return;
      }

      const d = parsed.data;
      const loaded: DuelCompetitorProfile = {
        id: `dna_${d.slug}`,
        botName: d.botName,
        archetype: d.archetype ?? d.personaConfig.archetypeTitle,
        estimatedElo: d.estimatedElo,
        styleVector: d.styleVector,
        openingBook: d.openingBook,
        personaConfig: d.personaConfig,
      };
      setSelectedPresetId(loaded.id);
      setOpponentBot(loaded);
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsAutoPlaying(false);
      duelChess.reset();
      setDuelFen(duelChess.fen());
      setLastMove(null);
      setDuelLogs([]);
      setDuelStatus(
        tx(
          `JSON DNA imported: ${localizeBotName(loaded.botName, "en")} (~${loaded.estimatedElo} ELO).`,
          `ADN JSON importé avec succès : ${loaded.botName} (~${loaded.estimatedElo} ELO).`
        )
      );
    } catch {
      setSlugError(
        tx("Unable to read this JSON file.", "Impossible de lire ce fichier JSON.")
      );
    }
  };

  const handleExportDuelPgn = () => {
    if (duelChess.history().length === 0) return;
    const whiteName =
      userBotColor === "w" ? userBot.botName : opponentBot.botName;
    const blackName =
      userBotColor === "b" ? userBot.botName : opponentBot.botName;
    const headerLines = [
      `[Event "P-Chess Duel de Clones IA vs IA"]`,
      `[Site "P-Chess"]`,
      `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, ".")}"]`,
      `[White "${whiteName.replace(/"/g, "'")}"]`,
      `[Black "${blackName.replace(/"/g, "'")}"]`,
    ];
    const pgnText = `${headerLines.join("\n")}\n\n${duelChess.pgn()}\n`;
    const blob = new Blob([pgnText], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p-chess-duel-${Date.now()}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const playNextDuelHalfMove = useCallback(async () => {
    if (duelChess.isGameOver() || stepComputing) {
      setIsAutoPlaying(false);
      return;
    }

    setStepComputing(true);
    const turnColor = duelChess.turn() as PlayerColor;
    const activeBot = turnColor === userBotColor ? userBot : opponentBot;
    const ply = duelChess.history().length + 1;

    try {
      const decision = await selectCloneMoveAsync(
        duelChess.fen(),
        activeBot.styleVector,
        activeBot.openingBook,
        activeBot.personaConfig,
        ply,
        activeBot.estimatedElo
      );

      if (!decision) {
        setIsAutoPlaying(false);
        setStepComputing(false);
        return;
      }

      const moveObj = duelChess.move(decision.san);
      if (moveObj) {
        setDuelFen(duelChess.fen());
        setLastMove({
          from: moveObj.from as Square,
          to: moveObj.to as Square,
        });

        const sourceLabel =
          decision.source === "opening_book"
            ? `Book (${decision.bookFrequencyPct ?? 100}%)`
            : decision.source === "opening_setup"
              ? `Setup DNA (${decision.setupFrequencyPct ?? 50}%)`
              : decision.source === "human_imprecision"
                ? tx("Human slip", "Hésitation humaine")
                : decision.engine === "stockfish19"
                  ? "Stockfish 19"
                  : "StyleVector";

        const displayBotName = localizeBotName(activeBot.botName, locale);
        const entry: DuelLogEntry = {
          ply,
          moveNumber: Math.ceil(ply / 2),
          color: turnColor,
          botName: displayBotName,
          san: moveObj.san,
          source: sourceLabel,
          commentary: localizeCloneDecisionCommentary(
            decision,
            extractOwnerNameFromBotName(activeBot.botName),
            activeBot.styleVector,
            locale
          ),
        };

        setDuelLogs((prev) => [entry, ...prev.slice(0, 29)]);

        if (duelChess.isCheckmate()) {
          setIsAutoPlaying(false);
          setDuelStatus(
            tx(
              `Checkmate on move ${Math.ceil(ply / 2)}! ${displayBotName} wins.`,
              `Échec et mat au coup ${Math.ceil(ply / 2)} ! Victoire de ${displayBotName}.`
            )
          );
        } else if (duelChess.isDraw() || ply >= 120) {
          setIsAutoPlaying(false);
          setDuelStatus(
            tx("Draw between both Clones!", "Match nul entre les deux clones !")
          );
        } else {
          setDuelStatus(
            tx(
              `${displayBotName} plays ${moveObj.san} (${sourceLabel})`,
              `${displayBotName} joue ${moveObj.san} (${sourceLabel})`
            )
          );
        }
      }
    } finally {
      setStepComputing(false);
    }
  }, [duelChess, locale, opponentBot, stepComputing, tx, userBot, userBotColor]);

  useEffect(() => {
    if (!isAutoPlaying) return;
    if (duelChess.isGameOver() || duelChess.history().length >= 120) {
      return;
    }
    if (stepComputing) return;

    timerRef.current = setTimeout(() => {
      playNextDuelHalfMove();
    }, 520);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [duelChess, duelFen, isAutoPlaying, playNextDuelHalfMove, stepComputing]);

  return (
    <div className="rounded-xl border border-slate-800 bg-arena-900 p-6 space-y-5">
      {/* Opponent Selector */}
      <div className="space-y-3 border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">
              {tx("Clone Duel Arena (Bot vs Bot)", "Arène « Duel de Clones » (IA vs IA)")}
            </h3>
            <p className="text-xs text-slate-400">
              {tx(
                "Compare your StyleVector and pit your Clone against a legend or a friend's Clone.",
                "Compare ton StyleVector et fais s'affronter ton clone contre une légende ou le clone d'un ami."
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {LEGEND_COMPETITORS.map((leg) => (
              <button
                key={leg.id}
                type="button"
                onClick={() => handleSelectPreset(leg.id)}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                  selectedPresetId === leg.id
                    ? "bg-amber-500 text-slate-950 font-bold"
                    : "border border-slate-700 bg-arena-950 text-slate-300 hover:text-white"
                }`}
              >
                {leg.botName.replace("Clone de ", "").replace("Clone d'", "")}
              </button>
            ))}
          </div>
        </div>

        {/* Friend Slug Loader + JSON DNA Import */}
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={handleLoadFriendSlug}
            className="flex flex-1 min-w-[240px] items-center gap-2"
          >
            <input
              type="text"
              value={customSlugInput}
              onChange={(e) => setCustomSlugInput(e.target.value)}
              placeholder={tx(
                "Paste a friend's clone slug / URL (e.g. ericrosen-eaa394)",
                "Colle le slug / lien d'un ami (ex: ericrosen-eaa394)"
              )}
              className="flex-1 rounded-md border border-slate-800 bg-arena-950 px-3 py-1.5 font-mono text-xs text-white focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loadingSlug || !customSlugInput.trim()}
              className="rounded-md border border-slate-700 bg-arena-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-slate-800 disabled:opacity-40"
            >
              {loadingSlug
                ? tx("Loading...", "Chargement...")
                : tx("Load", "Charger")}
            </button>
          </form>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportDnaJsonFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md border border-slate-700 bg-arena-950 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:border-amber-500/40 hover:bg-slate-800"
          >
            {tx("Import DNA (.json)", "Importer ADN (.json)")}
          </button>
        </div>

        {/* Public Clones Community Gallery */}
        {publicGallery.length > 0 && (
          <div className="rounded-lg border border-slate-800 bg-arena-950 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-semibold text-slate-300">
                {tx(
                  `Public Clones Gallery (${publicGallery.length})`,
                  `Galerie des Clones Publics (${publicGallery.length})`
                )}
              </span>
              <span>
                {tx(
                  "Click to load in Arena or challenge",
                  "Clique pour charger dans l'Arène ou défier"
                )}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {publicGallery.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-1 rounded border border-slate-800 bg-arena-900 px-2 py-1 text-[11px]"
                >
                  <button
                    type="button"
                    onClick={() => loadOpponentBySlug(item.slug)}
                    className={`font-semibold transition-colors ${
                      selectedPresetId === `slug_${item.slug}`
                        ? "text-amber-300"
                        : "text-slate-200 hover:text-emerald-300"
                    }`}
                  >
                    {localizeBotName(item.botName, locale)} (~{item.estimatedElo})
                  </button>
                  <Link
                    href={`/bot/${item.slug}`}
                    className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 hover:bg-slate-700"
                    title={tx("Open public challenge page", "Ouvrir la page de défi public")}
                  >
                    {tx("Challenge →", "Défier →")}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {slugError && (
          <p className="text-xs text-rose-400 font-medium">{slugError}</p>
        )}
      </div>

      {/* Comparative Radar + Duel Controls */}
      <div className="grid gap-4 sm:grid-cols-2 items-center rounded-lg border border-slate-800 bg-arena-950 p-4">
        <div className="flex flex-col items-center">
          <StyleRadarChart
            styleVector={userBot.styleVector}
            compareVector={opponentBot.styleVector}
            primaryLabel={localizeBotName(userBot.botName, locale)}
            compareLabel={localizeBotName(opponentBot.botName, locale)}
            size={230}
          />
        </div>

        <div className="space-y-3 text-xs">
          <div className="rounded-lg border border-slate-800 bg-arena-900 p-3">
            <div className="font-bold text-amber-300">
              {tx("Opponent:", "Adversaire :")}{" "}
              {localizeBotName(opponentBot.botName, locale)} (~
              {opponentBot.estimatedElo} ELO)
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {localizeArchetype(opponentBot.archetype, locale)}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-300 leading-relaxed">
              {opponentBot.personaConfig?.bio}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setIsAutoPlaying((p) => !p)}
              disabled={duelChess.isGameOver()}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-bold transition-colors ${
                isAutoPlaying
                  ? "bg-amber-500 text-slate-950"
                  : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              } disabled:opacity-40`}
            >
              {isAutoPlaying
                ? tx("Pause Duel", "Pause Duel")
                : tx("Start Auto Duel", "Lancer le Duel Auto")}
            </button>
            <button
              type="button"
              onClick={playNextDuelHalfMove}
              disabled={isAutoPlaying || stepComputing || duelChess.isGameOver()}
              className="rounded-md border border-slate-700 bg-arena-900 px-3 py-2 font-mono text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              {tx("+1 Move", "+1 Coup")}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                resetDuel(userBotColor === "w" ? "b" : "w")
              }
              className="rounded border border-slate-700 bg-arena-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
            >
              {tx("Clone color:", "Couleur clone :")}{" "}
              {userBotColor === "w"
                ? tx("White", "Blancs")
                : tx("Black", "Noirs")}
            </button>
            <div className="flex items-center gap-1.5">
              {duelLogs.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportDuelPgn}
                  className="rounded border border-slate-700 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                >
                  .PGN Duel
                </button>
              )}
              <button
                type="button"
                onClick={() => resetDuel(userBotColor)}
                className="rounded border border-slate-700 bg-arena-900 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
              >
                {tx("Reset", "Réinitialiser")}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <div className="rounded-lg border border-slate-800 bg-arena-950 px-3.5 py-2.5 font-mono text-xs text-emerald-300">
        {duelStatus ||
          tx(
            'Ready for Bot vs Bot duel. Click "Start Auto Duel" or "+1 Move".',
            "Prêt pour le duel IA vs IA. Clique sur « Lancer le Duel Auto » ou « +1 Coup »."
          )}
      </div>

      {/* Duel Board + Live Decision Log */}
      <div className="grid gap-4 sm:grid-cols-2 items-start">
        <div className="max-w-[300px] mx-auto w-full overflow-hidden rounded-xl border border-slate-800">
          <Chessboard
            id="CloneDuelBoard"
            position={duelFen}
            boardOrientation={userBotColor === "w" ? "white" : "black"}
            arePiecesDraggable={false}
            customSquareStyles={
              lastMove
                ? {
                    [lastMove.from]: {
                      backgroundColor: "rgba(16, 185, 129, 0.22)",
                    },
                    [lastMove.to]: {
                      backgroundColor: "rgba(16, 185, 129, 0.35)",
                    },
                  }
                : {}
            }
            customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
            customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
            animationDuration={75}
          />
        </div>

        <div className="h-[280px] overflow-y-auto space-y-2 pr-1">
          {duelLogs.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-arena-950 p-4 text-xs text-slate-400">
              {tx(
                "No moves played yet. Start the duel to watch how your ",
                "Aucun coup joué. Lance le duel pour observer comment ton "
              )}
              <strong className="text-emerald-300">OpeningTrie</strong>{" "}
              {tx("and", "et ton")}{" "}
              <strong className="text-emerald-300">StyleVector</strong>{" "}
              {tx("react against", "réagissent face à")}{" "}
              {localizeBotName(opponentBot.botName, locale)}.
            </div>
          ) : (
            duelLogs.map((log) => (
              <div
                key={log.ply}
                className="rounded-lg border border-slate-800 bg-arena-950 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-white">
                    {log.moveNumber}
                    {log.color === "w" ? "." : "..."} {log.san}{" "}
                    <span className="font-sans font-normal text-slate-400">
                      ({localizeBotName(log.botName, locale)})
                    </span>
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                    {log.source}
                  </span>
                </div>
                <p className="mt-1 text-[11px] italic text-slate-400">
                  &ldquo;{log.commentary}&rdquo;
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
