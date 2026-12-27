"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess, type Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { useSession } from "@/components/SessionProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { BlunderTrainerPanel } from "@/components/BlunderTrainerPanel";
import { STYLE_PRESET_PACKS, StylePresetPack } from "@/lib/sample-pgns";
import { parseAndAnalyzePgn, splitMultiPgn } from "@/lib/pgn-importer";
import { resolveMoveComparison } from "@/lib/chess-engine";
import { extractBlunderPuzzlesFromGames } from "@/lib/blunder-trainer";
import { buildAnnotatedPgn } from "@/lib/pgn-exporter";
import { localizeArchetype, localizeOpeningName } from "@/lib/i18n";
import type {
  GameSummaryStats,
  MoveClassification,
  MoveTelemetry,
  PlayerColor,
} from "@/types/chess";

interface StoredGameDTO {
  id: string;
  pgn: string;
  playerColor: PlayerColor;
  result: string;
  source: string;
  aiLevel: number | null;
  openingName: string | null;
  movesCount: number;
  summaryStats: GameSummaryStats;
  moveMetrics: MoveTelemetry[];
  createdAt: string;
}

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

const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function GamesAndImportPage() {
  const { refreshSession } = useSession();
  const { locale, tx } = useLanguage();

  const [games, setGames] = useState<StoredGameDTO[]>([]);
  const [loadingGames, setLoadingGames] = useState<boolean>(true);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [replayPly, setReplayPly] = useState<number>(0);

  // Mode switcher: "inspector" (game replay) vs "trainer" (blunder puzzle trainer)
  const [labViewMode, setLabViewMode] = useState<"inspector" | "trainer">(
    "inspector"
  );
  const [puzzleSolvedIds, setPuzzleSolvedIds] = useState<string[]>([]);

  const [importTab, setImportTab] = useState<"external" | "presets" | "pgn">(
    "external"
  );
  const [rawPgnInput, setRawPgnInput] = useState<string>("");
  const [pgnColor, setPgnColor] = useState<PlayerColor>("w");
  const [pgnUsername, setPgnUsername] = useState<string>("");

  const [extPlatform, setExtPlatform] = useState<"lichess" | "chesscom">(
    "lichess"
  );
  const [extUsername, setExtUsername] = useState<string>("");
  const [extMaxGames, setExtMaxGames] = useState<number>(60);
  const [extPerfType, setExtPerfType] = useState<
    "all" | "bullet" | "blitz" | "rapid"
  >("all");
  const [autoSyncClone, setAutoSyncClone] = useState<boolean>(true);
  const [replaceExisting, setReplaceExisting] = useState<boolean>(true);
  const [syncedBotResult, setSyncedBotResult] = useState<{
    slug: string;
    archetype: string;
    estimatedElo: number;
    gamesAnalyzed: number;
    whiteGamesCount?: number;
    blackGamesCount?: number;
    openingFidelityPct?: number;
  } | null>(null);

  const [importing, setImporting] = useState<boolean>(false);
  const [importMessage, setImportMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchGames = useCallback(async () => {
    setLoadingGames(true);
    try {
      const res = await fetch("/api/games", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const list: StoredGameDTO[] = data.games ?? [];
        setGames(list);
        if (list.length > 0 && !selectedGameId) {
          setSelectedGameId(list[0].id);
          setReplayPly(list[0].moveMetrics.length);
        }
      }
    } catch (err) {
      console.error("Failed to load games:", err);
    } finally {
      setLoadingGames(false);
    }
  }, [selectedGameId]);

  useEffect(() => {
    let active = true;
    fetch("/api/games", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list: StoredGameDTO[] = data.games ?? [];
        setGames(list);
        if (list.length > 0) {
          setSelectedGameId((prev) => prev ?? list[0].id);
          setReplayPly(list[0].moveMetrics.length);
        }
      })
      .catch((err) => {
        console.error("Failed to load games:", err);
      })
      .finally(() => {
        if (active) setLoadingGames(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? games[0] ?? null,
    [games, selectedGameId]
  );

  // Build full replay timeline even for fast-imported repertoire games (moveMetrics = [])
  const replaySteps = useMemo(() => {
    if (!selectedGame) return [];
    if (selectedGame.moveMetrics.length > 0) {
      return selectedGame.moveMetrics.map((m) => ({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        san: m.san,
        fenAfter: m.fenAfter,
        telemetry: m,
      }));
    }
    const probe = new Chess();
    try {
      probe.loadPgn(selectedGame.pgn);
    } catch {
      return [];
    }
    const history = probe.history({ verbose: true });
    const replay = new Chess();
    return history.map((mv, idx) => {
      replay.move(mv.san);
      return {
        ply: idx + 1,
        moveNumber: Math.ceil((idx + 1) / 2),
        color: mv.color as PlayerColor,
        san: mv.san,
        fenAfter: replay.fen(),
        telemetry: null as MoveTelemetry | null,
      };
    });
  }, [selectedGame]);

  const effectiveReplayPly = Math.min(replayPly, replaySteps.length);

  const currentReplayStep = useMemo(() => {
    if (effectiveReplayPly <= 0 || replaySteps.length === 0) return null;
    return replaySteps[effectiveReplayPly - 1] ?? null;
  }, [effectiveReplayPly, replaySteps]);

  const currentReplayFen = currentReplayStep?.fenAfter ?? INITIAL_FEN;
  const currentReplayMove = currentReplayStep?.telemetry ?? null;

  const currentReplayComparison = useMemo(() => {
    if (!currentReplayMove) return null;
    return resolveMoveComparison(currentReplayMove);
  }, [currentReplayMove]);

  const replayArrows = useMemo(() => {
    if (!currentReplayComparison) return [];
    const arrows: Array<[Square, Square, string?]> = [];
    if (currentReplayComparison.isSuboptimal) {
      arrows.push([
        currentReplayComparison.playedFrom,
        currentReplayComparison.playedTo,
        "rgba(244, 63, 94, 0.85)",
      ]);
      arrows.push([
        currentReplayComparison.bestFrom,
        currentReplayComparison.bestTo,
        "rgba(16, 185, 129, 0.92)",
      ]);
    } else {
      arrows.push([
        currentReplayComparison.playedFrom,
        currentReplayComparison.playedTo,
        "rgba(16, 185, 129, 0.75)",
      ]);
    }
    return arrows;
  }, [currentReplayComparison]);

  useEffect(() => {
    if (!selectedGame || replaySteps.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setReplayPly((p) => Math.max(0, Math.min(replaySteps.length, p) - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setReplayPly((p) => Math.min(replaySteps.length, p + 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [replaySteps.length, selectedGame]);

  const globalStats = useMemo(() => {
    if (games.length === 0) {
      return { accuracy: 0, aggression: 0, solidity: 0, acpl: 0 };
    }
    const sum = games.reduce(
      (acc, g) => {
        acc.accuracy += g.summaryStats?.accuracyPercent ?? 75;
        acc.aggression += g.summaryStats?.aggressionScore ?? 50;
        acc.solidity += g.summaryStats?.solidityScore ?? 50;
        acc.acpl += g.summaryStats?.acpl ?? 35;
        return acc;
      },
      { accuracy: 0, aggression: 0, solidity: 0, acpl: 0 }
    );
    return {
      accuracy: Math.round(sum.accuracy / games.length),
      aggression: Math.round(sum.aggression / games.length),
      solidity: Math.round(sum.solidity / games.length),
      acpl: Math.round(sum.acpl / games.length),
    };
  }, [games]);

  const blunderPuzzles = useMemo(
    () => extractBlunderPuzzlesFromGames(games),
    [games]
  );

  const handleMarkPuzzleSolved = useCallback((puzzleId: string) => {
    setPuzzleSolvedIds((prev) =>
      prev.includes(puzzleId) ? prev : [...prev, puzzleId]
    );
  }, []);

  const handleExportSelectedPgn = () => {
    if (!selectedGame) return;
    const annotated = buildAnnotatedPgn({
      pgn: selectedGame.pgn,
      openingName: selectedGame.openingName,
      playerColor: selectedGame.playerColor,
      result: selectedGame.result,
      moveMetrics: selectedGame.moveMetrics,
    });
    const blob = new Blob([annotated], { type: "application/x-chess-pgn" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pchess-${selectedGame.id.slice(0, 8)}-annotated.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleLoadPresetPack = async (pack: StylePresetPack) => {
    setImporting(true);
    setImportMessage(null);
    let importedCount = 0;

    try {
      for (const sample of pack.games) {
        const res = await fetch("/api/games", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pgn: sample.pgn,
            playerColor: sample.playerColor,
            result: sample.result,
            source: "pgn_import",
          }),
        });
        if (res.ok) importedCount++;
      }

      await refreshSession();
      await fetchGames();
      setImportMessage({
        type: "success",
        text: tx(
          `${importedCount} games from "${pack.name}" analyzed and added to your profile.`,
          `${importedCount} parties du « ${pack.nameFr} » analysées et ajoutées à ton profil.`
        ),
      });
    } catch {
      setImportMessage({
        type: "error",
        text: tx(
          "Error loading calibration preset pack.",
          "Erreur lors du chargement du pack de calibration."
        ),
      });
    } finally {
      setImporting(false);
    }
  };

  const handleManualPgnImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const chunks = splitMultiPgn(rawPgnInput, 25);
    if (chunks.length === 0) return;

    setImporting(true);
    setImportMessage(null);
    let successCount = 0;

    try {
      for (const chunk of chunks) {
        const parsed = parseAndAnalyzePgn(
          chunk,
          pgnColor,
          pgnUsername.trim() || undefined
        );
        if (!parsed) continue;

        const res = await fetch("/api/games", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pgn: parsed.pgn,
            playerColor: parsed.playerColor,
            result: parsed.result,
            source: "pgn_import",
            moveMetrics: parsed.moveMetrics,
          }),
        });
        if (res.ok) successCount++;
      }

      if (successCount === 0) {
        setImportMessage({
          type: "error",
          text: tx(
            "No valid PGN game (minimum 2 full moves) could be extracted.",
            "Aucune partie PGN valide (minimum 2 coups complets) n'a pu être extraite."
          ),
        });
      } else {
        setRawPgnInput("");
        await refreshSession();
        await fetchGames();
        setImportMessage({
          type: "success",
          text: tx(
            `${successCount} PGN game(s) analyzed and saved.`,
            `${successCount} partie(s) PGN analysée(s) et enregistrée(s).`
          ),
        });
      }
    } catch {
      setImportMessage({
        type: "error",
        text: tx("Error importing PGN.", "Erreur lors de l'import PGN."),
      });
    } finally {
      setImporting(false);
    }
  };

  const executeExternalImport = async (
    platform: "lichess" | "chesscom",
    usernameToImport: string
  ) => {
    const cleanHandle = usernameToImport.trim();
    if (!cleanHandle) return;

    setImporting(true);
    setImportMessage(null);
    setSyncedBotResult(null);

    try {
      const res = await fetch("/api/games/import-external", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          username: cleanHandle,
          maxGames: extMaxGames,
          perfType: extPerfType,
          autoSyncClone,
          replaceExisting,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setImportMessage({
          type: "error",
          text:
            data.error ||
            tx(
              `Unable to import games for "${cleanHandle}".`,
              `Impossible d'importer les parties de « ${cleanHandle} ».`
            ),
        });
        return;
      }

      await refreshSession();
      await fetchGames();

      const platformLabel = platform === "lichess" ? "Lichess" : "Chess.com";
      const dupText =
        data.skippedDuplicates > 0
          ? tx(
              ` (${data.skippedDuplicates} duplicate(s) skipped)`,
              ` (${data.skippedDuplicates} doublon(s) ignoré(s))`
            )
          : "";

      if (data.importedCount === 0 && data.skippedDuplicates > 0) {
        setImportMessage({
          type: "success",
          text: tx(
            `All recent games for "${cleanHandle}" on ${platformLabel} were already in your lab.`,
            `Toutes les parties récentes de « ${cleanHandle} » sur ${platformLabel} étaient déjà présentes dans ton laboratoire.`
          ),
        });
      } else {
        setImportMessage({
          type: "success",
          text: tx(
            `${data.importedCount} game(s) from "${cleanHandle}" imported from ${platformLabel}${dupText}.`,
            `${data.importedCount} partie(s) de « ${cleanHandle} » importée(s) et analysée(s) depuis ${platformLabel}${dupText}.`
          ),
        });
      }

      if (data.cloneSynced && data.bot) {
        setSyncedBotResult(data.bot);
      }
    } catch {
      setImportMessage({
        type: "error",
        text: tx(
          "Network error while connecting to the external chess platform.",
          "Erreur réseau lors de la connexion à l'API externe."
        ),
      });
    } finally {
      setImporting(false);
    }
  };

  const handleExternalImport = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeExternalImport(extPlatform, extUsername);
  };

  const handleClearAllGames = async () => {
    if (games.length === 0) return;
    try {
      const res = await fetch("/api/games?all=true", { method: "DELETE" });
      if (res.ok) {
        await refreshSession();
        setGames([]);
        setSelectedGameId(null);
        setReplayPly(0);
        setSyncedBotResult(null);
        setImportMessage({
          type: "success",
          text: tx(
            "Game history cleared. You can now import a clean set of games for your Clone.",
            "Historique vidé. Tu peux maintenant importer un lot propre de parties pour ton Clone."
          ),
        });
      }
    } catch (err) {
      console.error("Clear all games error:", err);
    }
  };

  const handleDeleteGame = async (id: string) => {
    try {
      const res = await fetch(`/api/games?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await refreshSession();
        const remaining = games.filter((g) => g.id !== id);
        setGames(remaining);
        if (selectedGameId === id) {
          setSelectedGameId(remaining[0]?.id ?? null);
          setReplayPly(remaining[0]?.moveMetrics.length ?? 0);
        }
      }
    } catch (err) {
      console.error("Delete error:", err);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header & Aggregated Metrics */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-arena-900 p-6">
        <div>
          <h1 className="text-xl font-bold text-white">
            {tx(
              "Games Lab & Fast Import",
              "Laboratoire de Parties & Importation Rapide"
            )}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            {tx(
              "Inspect your game telemetry or feed your AI Clone via Lichess, Chess.com, Style Packs, or raw PGN.",
              "Inspecte la télémétrie de tes parties ou alimente ton Clone IA via nos Packs de Style, PGN ou Lichess."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-4 rounded-lg border border-slate-800 bg-arena-950 px-4 py-2 font-mono text-xs">
            <div>
              <span className="text-slate-400">{tx("Games: ", "Parties : ")}</span>
              <strong className="text-white">{games.length}</strong>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-400">
                {tx("Avg Precision: ", "Précision moy. : ")}
              </span>
              <strong className="text-emerald-400">
                {globalStats.accuracy}%
              </strong>
            </div>
            <div className="h-3 w-px bg-slate-800" />
            <div>
              <span className="text-slate-400">
                {tx("Aggression: ", "Agressivité : ")}
              </span>
              <strong className="text-rose-400">
                {globalStats.aggression}
              </strong>
            </div>
          </div>

          {games.length >= 1 && (
            <Link
              href="/clone"
              className="rounded-md bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              {tx(
                "Generate / Update my AI Clone →",
                "Générer / Mettre à jour mon Clone IA →"
              )}
            </Link>
          )}
        </div>
      </div>

      {/* Multi-Source Import Hub */}
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-sm font-bold text-white">
              {tx(
                "Automatic Import & AI Clone Calibration",
                "Import Automatique & Alimentation du Clone IA"
              )}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {tx(
                "Fetch your public games directly from Lichess or Chess.com with real per-move thinking times (%clk).",
                "Aspire directement tes parties publiques depuis Lichess ou Chess.com avec leurs temps de réflexion réels (%clk)."
              )}
            </p>
          </div>

          <div className="flex rounded-lg border border-slate-800 bg-arena-950 p-1">
            <button
              type="button"
              onClick={() => {
                setImportTab("external");
                setImportMessage(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                importTab === "external"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Lichess / Chess.com
            </button>
            <button
              type="button"
              onClick={() => {
                setImportTab("presets");
                setImportMessage(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                importTab === "presets"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tx("Style Packs (1-Click)", "Packs de Style (1-Clic)")}
            </button>
            <button
              type="button"
              onClick={() => {
                setImportTab("pgn");
                setImportMessage(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                importTab === "pgn"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tx("Paste PGN", "Coller PGN")}
            </button>
          </div>
        </div>

        {importMessage && (
          <div
            className={`mt-4 rounded-lg border border-slate-700 px-4 py-3 text-xs font-medium ${
              importMessage.type === "success"
                ? "bg-emerald-500/10 text-emerald-300"
                : "bg-rose-500/10 text-rose-300"
            }`}
          >
            {importMessage.text}
          </div>
        )}

        {syncedBotResult && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-700 bg-arena-950 p-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  {tx("CLONE SYNCED", "CLONE SYNCHRONISÉ")}
                </span>
                <span className="text-sm font-bold text-white">
                  {tx("Detected archetype:", "Archétype détecté :")}{" "}
                  {localizeArchetype(syncedBotResult.archetype, locale)}
                </span>
              </div>
              <p className="mt-1 font-mono text-xs text-slate-400">
                {tx("Rating:", "ELO :")} {syncedBotResult.estimatedElo} •{" "}
                {tx(
                  `${syncedBotResult.gamesAnalyzed} game(s)`,
                  `${syncedBotResult.gamesAnalyzed} partie(s)`
                )}
                {typeof syncedBotResult.whiteGamesCount === "number" &&
                typeof syncedBotResult.blackGamesCount === "number"
                  ? ` (${syncedBotResult.whiteGamesCount}W / ${syncedBotResult.blackGamesCount}B)`
                  : ""}
                {typeof syncedBotResult.openingFidelityPct === "number"
                  ? ` • ${tx("LOO Match:", "Fidélité LOO :")} ${syncedBotResult.openingFidelityPct}%`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/clone"
                className="rounded-md border border-slate-700 bg-arena-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
              >
                {tx("Inspect 5D Radar →", "Inspecter le Radar 5D →")}
              </Link>
              <Link
                href={`/bot/${syncedBotResult.slug}`}
                className="rounded-md bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                {tx("Challenge this Clone →", "Affronter ce Clone →")}
              </Link>
            </div>
          </div>
        )}

        {/* Tab 1: Automatic Lichess / Chess.com Import */}
        {importTab === "external" && (
          <div className="mt-5 space-y-5">
            <form onSubmit={handleExternalImport} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* Platform Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {tx("Source platform", "Plateforme source")}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-arena-950 p-1">
                    <button
                      type="button"
                      onClick={() => setExtPlatform("lichess")}
                      className={`rounded-md py-2 text-xs font-bold transition-colors ${
                        extPlatform === "lichess"
                          ? "bg-emerald-500 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Lichess.org
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtPlatform("chesscom")}
                      className={`rounded-md py-2 text-xs font-bold transition-colors ${
                        extPlatform === "chesscom"
                          ? "bg-emerald-500 text-slate-950"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Chess.com
                    </button>
                  </div>
                </div>

                {/* Username Input */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {tx(
                      `Public ${extPlatform === "lichess" ? "Lichess" : "Chess.com"} username`,
                      `Pseudo public ${extPlatform === "lichess" ? "Lichess" : "Chess.com"}`
                    )}
                  </label>
                  <input
                    type="text"
                    required
                    value={extUsername}
                    onChange={(e) => setExtUsername(e.target.value)}
                    placeholder={
                      extPlatform === "lichess"
                        ? "e.g. EricRosen, DrNykterstein..."
                        : "e.g. Hikaru, GothamChess..."
                    }
                    className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3.5 py-2 text-sm text-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                {/* Cadence Filter */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {tx("Time control", "Cadence de jeu")}
                  </label>
                  <select
                    value={extPerfType}
                    onChange={(e) =>
                      setExtPerfType(
                        e.target.value as "all" | "bullet" | "blitz" | "rapid"
                      )
                    }
                    className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3 py-2 text-xs font-semibold text-slate-200 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="all">{tx("All speeds", "Toutes cadences")}</option>
                    <option value="blitz">{tx("Blitz only", "Blitz uniquement")}</option>
                    <option value="rapid">{tx("Rapid only", "Rapide uniquement")}</option>
                    <option value="bullet">{tx("Bullet only", "Bullet uniquement")}</option>
                  </select>
                </div>

                {/* Number of Games */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    {tx("Games count", "Volume")}
                  </label>
                  <select
                    value={extMaxGames}
                    onChange={(e) => setExtMaxGames(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-arena-950 px-3 py-2 font-mono text-xs font-semibold text-slate-200 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value={20}>20 {tx("games", "parties")}</option>
                    <option value={40}>40 {tx("games", "parties")}</option>
                    <option value={60}>
                      60 {tx("games (Default)", "parties (Par défaut)")}
                    </option>
                    <option value={100}>100 {tx("games", "parties")}</option>
                    <option value={150}>
                      150 {tx("games (Deep Repertoire)", "parties (Répertoire profond)")}
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={replaceExisting}
                      onChange={(e) => setReplaceExisting(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-arena-950 text-emerald-500 focus:ring-0"
                    />
                    <span>
                      {tx(
                        "Replace previous games (pure clone)",
                        "Remplacer les anciennes parties (clone pur)"
                      )}
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={autoSyncClone}
                      onChange={(e) => setAutoSyncClone(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-arena-950 text-emerald-500 focus:ring-0"
                    />
                    <span>
                      {tx(
                        "Auto-sync my ",
                        "Synchroniser mon "
                      )}
                      <strong className="text-white">
                        {tx("AI Clone", "Clone IA")}
                      </strong>
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={importing}
                  className="rounded-md bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {importing
                    ? tx(
                        `Fetching ${extMaxGames} games from ${extPlatform === "lichess" ? "Lichess" : "Chess.com"}...`,
                        `Import de ${extMaxGames} parties depuis ${extPlatform === "lichess" ? "Lichess" : "Chess.com"}...`
                      )
                    : tx(
                        `Import ${extMaxGames} games & Clone`,
                        `Importer ${extMaxGames} parties & Cloner`
                      )}
                </button>
              </div>
            </form>

            {/* Quick Test Profiles */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3.5 text-xs">
              <span className="text-slate-400 font-medium">
                {tx(
                  "Try 1-click import with a public player:",
                  "Tester en 1 clic avec un profil public :"
                )}
              </span>
              {[
                { platform: "lichess" as const, user: "EricRosen", tag: "Lichess" },
                { platform: "lichess" as const, user: "DrNykterstein", tag: "Lichess" },
                { platform: "chesscom" as const, user: "Hikaru", tag: "Chess.com" },
                { platform: "chesscom" as const, user: "GothamChess", tag: "Chess.com" },
              ].map((preset) => (
                <button
                  key={`${preset.platform}-${preset.user}`}
                  type="button"
                  disabled={importing}
                  onClick={() => {
                    setExtPlatform(preset.platform);
                    setExtUsername(preset.user);
                    executeExternalImport(preset.platform, preset.user);
                  }}
                  className="rounded border border-slate-800 bg-arena-950 px-2.5 py-1 font-mono text-[11px] text-slate-300 hover:border-slate-600 hover:text-emerald-300 disabled:opacity-50"
                >
                  {preset.user}{" "}
                  <span className="text-slate-500">({preset.tag})</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tab 2: 1-Click Preset Packs */}
        {importTab === "presets" && (
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {STYLE_PRESET_PACKS.map((pack) => (
              <div
                key={pack.id}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-arena-950 p-5"
              >
                <div>
                  <span className="inline-block rounded border border-slate-700 bg-arena-900 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {locale === "fr" ? pack.badgeFr : pack.badge}
                  </span>
                  <h3 className="mt-2.5 text-base font-bold text-white">
                    {locale === "fr" ? pack.nameFr : pack.name}
                  </h3>
                  <p className="text-xs font-medium text-slate-300 mt-0.5">
                    {locale === "fr" ? pack.subtitleFr : pack.subtitle}
                  </p>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                    {locale === "fr" ? pack.descriptionFr : pack.description}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={importing}
                  onClick={() => handleLoadPresetPack(pack)}
                  className="mt-4 w-full rounded-md border border-slate-700 bg-arena-900 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 transition-colors disabled:opacity-50"
                >
                  {importing
                    ? tx("Analyzing...", "Analyse en cours...")
                    : tx("Inject these 3 games", "Injecter ces 3 parties")}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Raw PGN Import */}
        {importTab === "pgn" && (
          <form onSubmit={handleManualPgnImport} className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-xs font-semibold text-slate-300">
                {tx(
                  "Paste one or more full PGNs (up to 25 games at once):",
                  "Colle un ou plusieurs PGN complets (jusqu'à 25 parties d'un coup) :"
                )}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={pgnUsername}
                  onChange={(e) => setPgnUsername(e.target.value)}
                  placeholder={tx(
                    "Optional: your PGN username (auto color)",
                    "Optionnel : ton pseudo PGN (couleur auto)"
                  )}
                  className="w-56 rounded-md border border-slate-700 bg-arena-950 px-2.5 py-1 text-xs text-white focus:border-emerald-600 focus:outline-none"
                />
                <span className="text-xs text-slate-400">
                  {tx("Fallback color:", "Couleur par défaut :")}
                </span>
                <button
                  type="button"
                  onClick={() => setPgnColor("w")}
                  className={`rounded px-2.5 py-1 text-xs font-semibold ${
                    pgnColor === "w"
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-arena-950 text-slate-400 border border-slate-800"
                  }`}
                >
                  {tx("White", "Blancs")}
                </button>
                <button
                  type="button"
                  onClick={() => setPgnColor("b")}
                  className={`rounded px-2.5 py-1 text-xs font-semibold ${
                    pgnColor === "b"
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-arena-950 text-slate-400 border border-slate-800"
                  }`}
                >
                  {tx("Black", "Noirs")}
                </button>
              </div>
            </div>

            <textarea
              rows={5}
              required
              value={rawPgnInput}
              onChange={(e) => setRawPgnInput(e.target.value)}
              placeholder="1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 ..."
              className="w-full rounded-lg border border-slate-700 bg-arena-950 p-3.5 font-mono text-xs text-slate-200 focus:border-emerald-600 focus:outline-none"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={importing}
                className="rounded-md bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {importing
                  ? tx("Analyzing telemetry...", "Analyse télémétrique...")
                  : tx("Analyze & Import PGN", "Analyser & Importer le PGN")}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Mode Switcher: Replay Inspector vs Personal Blunder Trainer */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-arena-900 px-5 py-3.5">
        <div className="flex rounded-lg border border-slate-800 bg-arena-950 p-1">
          <button
            type="button"
            onClick={() => setLabViewMode("inspector")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors ${
              labViewMode === "inspector"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {tx(`Game Inspector (${games.length})`, `Inspecteur de Parties (${games.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setLabViewMode("trainer")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors ${
              labViewMode === "trainer"
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {tx(
              `Blunder Trainer (${blunderPuzzles.length})`,
              `Entraîneur : Corriger mes Gaffes (${blunderPuzzles.length})`
            )}
          </button>
        </div>

        <div className="flex items-center gap-3">
          {games.length > 0 && (
            <button
              type="button"
              onClick={handleClearAllGames}
              className="rounded-md border border-slate-700 bg-arena-950 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"
            >
              {tx("Clear history", "Vider l'historique")}
            </button>
          )}
          <span className="font-mono text-xs text-slate-400">
            {labViewMode === "trainer"
              ? tx(
                  `${puzzleSolvedIds.length} / ${blunderPuzzles.length} puzzles solved`,
                  `${puzzleSolvedIds.length} / ${blunderPuzzles.length} défis corrigés`
                )
              : tx(
                  "Click a game to replay every move",
                  "Clique sur une partie pour rejouer chaque coup"
                )}
          </span>
        </div>
      </div>

      {/* Main Content: Games List + Interactive Replay Inspector OR Blunder Trainer */}
      {labViewMode === "trainer" ? (
        <BlunderTrainerPanel
          puzzles={blunderPuzzles}
          solvedIds={puzzleSolvedIds}
          onMarkSolved={handleMarkPuzzleSolved}
        />
      ) : loadingGames ? (
        <div className="h-64 animate-pulse rounded-xl bg-arena-900 border border-slate-800" />
      ) : games.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-arena-900 p-12 text-center">
          <h3 className="text-base font-bold text-white">
            {tx("No games recorded yet", "Aucune partie enregistrée pour le moment")}
          </h3>
          <p className="mt-1 text-xs text-slate-400 max-w-md mx-auto">
            {tx(
              "Play against the AI in the Arena or click one of the ",
              "Joue contre l'IA dans l'Arène ou clique sur un des "
            )}
            <strong className="text-emerald-300">
              {tx("1-Click Style Packs", "Packs de Style 1-Clic")}
            </strong>
            {tx(
              " above to test the cloning engine right away.",
              " ci-dessus pour tester immédiatement le moteur de clonage."
            )}
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Stored Games List */}
          <div className="lg:col-span-5 space-y-3 max-h-[640px] overflow-y-auto pr-1">
            {games.map((g, idx) => {
              const isSelected = selectedGame?.id === g.id;
              return (
                <div
                  key={g.id}
                  onClick={() => {
                    setSelectedGameId(g.id);
                    setReplayPly(
                      g.moveMetrics.length > 0
                        ? g.moveMetrics.length
                        : g.movesCount * 2
                    );
                  }}
                  className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                    isSelected
                      ? "border-slate-500 bg-arena-900"
                      : "border-slate-800 bg-arena-900/50 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-emerald-400">
                          #{games.length - idx}
                        </span>
                        <h4 className="text-sm font-bold text-white">
                          {g.openingName
                            ? localizeOpeningName(g.openingName, locale)
                            : tx("Chess Game", "Partie d'échecs")}
                        </h4>
                        <span className="rounded border border-slate-700 bg-arena-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                          {g.source === "lichess_import"
                            ? "Lichess"
                            : g.source === "chesscom_import"
                              ? "Chess.com"
                              : g.source === "pgn_import"
                                ? "PGN"
                                : tx("AI Arena", "Arène IA")}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {tx("Color:", "Couleur :")}{" "}
                        <strong className="text-slate-200">
                          {g.playerColor === "w"
                            ? tx("White", "Blancs")
                            : tx("Black", "Noirs")}
                        </strong>{" "}
                        • {g.movesCount} {tx("moves", "coups")} •{" "}
                        {tx("Result:", "Résultat :")}{" "}
                        <strong className="text-slate-200">{g.result}</strong>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGame(g.id);
                      }}
                      className="rounded px-2 py-1 text-[11px] text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                      title={tx("Delete this game", "Supprimer cette partie")}
                    >
                      {tx("Delete", "Supprimer")}
                    </button>
                  </div>

                  {/* Mini Metrics Bar */}
                  <div className="mt-3 grid grid-cols-3 gap-2 pt-3 border-t border-slate-800 text-center text-[11px]">
                    <div className="rounded bg-arena-950 py-1.5 px-2">
                      <span className="text-slate-400 block">
                        {tx("Precision", "Précision")}
                      </span>
                      <strong className="font-mono text-emerald-400">
                        {g.summaryStats?.accuracyPercent ?? 80}%
                      </strong>
                    </div>
                    <div className="rounded bg-arena-950 py-1.5 px-2">
                      <span className="text-slate-400 block">
                        {tx("Aggression", "Agressivité")}
                      </span>
                      <strong className="font-mono text-rose-400">
                        {g.summaryStats?.aggressionScore ?? 50}
                      </strong>
                    </div>
                    <div className="rounded bg-arena-950 py-1.5 px-2">
                      <span className="text-slate-400 block">
                        {tx("Solidity", "Solidité")}
                      </span>
                      <strong className="font-mono text-sky-400">
                        {g.summaryStats?.solidityScore ?? 50}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Interactive Replay & Move Telemetry Inspector */}
          {selectedGame && (
            <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-arena-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {tx("Telemetry Inspector:", "Inspecteur Télémétrique :")}{" "}
                    {selectedGame.openingName
                      ? localizeOpeningName(selectedGame.openingName, locale)
                      : tx("Chess Game", "Partie d'échecs")}
                  </h3>
                  <p className="font-mono text-xs text-slate-400">
                    ACPL : {selectedGame.summaryStats?.acpl ?? 0} cp •{" "}
                    {tx("Blunders:", "Gaffes :")}{" "}
                    {selectedGame.summaryStats?.blundersCount ?? 0} •{" "}
                    {tx("Mistakes:", "Erreurs :")}{" "}
                    {selectedGame.summaryStats?.mistakesCount ?? 0}
                  </p>
                </div>

                {/* Step-by-step replay controls + Annotated PGN export */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportSelectedPgn}
                    className="rounded-lg border border-slate-700 bg-arena-950 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-slate-800"
                    title={tx(
                      "Download PGN enriched with engine evaluations",
                      "Télécharger le fichier PGN enrichi avec les évaluations moteur"
                    )}
                  >
                    {tx("Export Annotated PGN (.pgn)", "Exporter PGN annoté (.pgn)")}
                  </button>
                  <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-arena-950 p-1 font-mono text-xs">
                  <button
                    type="button"
                    onClick={() => setReplayPly(0)}
                    className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    |&lt;
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReplayPly((p) => Math.max(0, Math.min(replaySteps.length, p) - 1))
                    }
                    className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    &lt;
                  </button>
                  <span className="px-2.5 font-bold text-slate-200">
                    {effectiveReplayPly} / {replaySteps.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setReplayPly((p) => Math.min(replaySteps.length, p + 1))
                    }
                    className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    &gt;
                  </button>
                  <button
                    type="button"
                    onClick={() => setReplayPly(replaySteps.length)}
                    className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    &gt;|
                  </button>
                  </div>
                </div>
              </div>

              <div className="mt-4 grid gap-5 md:grid-cols-12 items-start">
                <div className="md:col-span-6 max-w-[340px] mx-auto w-full overflow-hidden rounded-xl border border-slate-800">
                  <Chessboard
                    id="ReplayInspectorBoard"
                    position={currentReplayFen}
                    boardOrientation={
                      selectedGame.playerColor === "w" ? "white" : "black"
                    }
                    arePiecesDraggable={false}
                    customArrows={replayArrows}
                    customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
                    customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
                  />
                </div>

                <div className="md:col-span-6 flex flex-col h-[320px]">
                  {currentReplayMove ? (
                    <div className="mb-3 rounded-lg border border-slate-800 bg-arena-950 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white font-mono">
                          {tx("Move", "Coup")} {currentReplayMove.moveNumber}
                          {currentReplayMove.color === "w" ? "." : "..."}{" "}
                          {currentReplayMove.san}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                            BADGE_MAP[currentReplayMove.classification].cls
                          }`}
                        >
                          {locale === "fr"
                            ? BADGE_MAP[currentReplayMove.classification].fr
                            : BADGE_MAP[currentReplayMove.classification].en}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="text-slate-400">
                          {tx("Loss:", "Perte :")} {currentReplayMove.cpLoss} cp •{" "}
                          {tx("Time:", "Temps :")}{" "}
                          {(currentReplayMove.timeSpentMs / 1000).toFixed(1)}s
                        </span>
                        {currentReplayComparison?.isSuboptimal ? (
                          <span className="text-emerald-400">
                            {tx("Best:", "Meilleur :")}{" "}
                            <strong>{currentReplayComparison.bestSan}</strong>
                          </span>
                        ) : (
                          <span className="text-emerald-400/90">
                            Optimal ({currentReplayComparison?.bestSan ?? currentReplayMove.san})
                          </span>
                        )}
                      </div>
                    </div>
                  ) : currentReplayStep ? (
                    <div className="mb-3 rounded-lg border border-slate-800 bg-arena-950 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white font-mono">
                          {tx("Move", "Coup")} {currentReplayStep.moveNumber}
                          {currentReplayStep.color === "w" ? "." : "..."}{" "}
                          {currentReplayStep.san}
                        </span>
                        <span className="rounded border border-slate-700 bg-arena-900 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          {tx("Repertoire PGN", "PGN Répertoire")}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {tx(
                          "Fast-imported for your OpeningTrie & Setup DNA (deep engine telemetry is computed on your 8 most recent games).",
                          "Import rapide pour ton OpeningTrie & Setup DNA (la télémétrie profonde est calculée sur les 8 parties les plus récentes)."
                        )}
                      </p>
                    </div>
                  ) : null}

                  <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                    {replaySteps.map((step, i) => {
                      const active = effectiveReplayPly === i + 1;
                      const b = step.telemetry
                        ? BADGE_MAP[step.telemetry.classification]
                        : null;
                      return (
                        <button
                          key={step.ply}
                          type="button"
                          onClick={() => setReplayPly(i + 1)}
                          className={`w-full flex items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                            active
                              ? "bg-arena-800 border border-slate-600 text-white"
                              : "bg-arena-950/60 hover:bg-arena-950 text-slate-300"
                          }`}
                        >
                          <span className="font-mono">
                            {step.moveNumber}
                            {step.color === "w" ? "." : "..."}{" "}
                            <strong>{step.san}</strong>
                          </span>
                          {b ? (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] ${b.cls}`}
                            >
                              {locale === "fr" ? b.fr : b.en}
                            </span>
                          ) : (
                            <span className="font-mono text-[10px] text-slate-500">
                              PGN
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
