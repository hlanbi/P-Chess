"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import {
  computeGameSummaryStats,
  evaluateBoardWhiteCp,
  resolveMoveComparison,
} from "@/lib/chess-engine";
import {
  analyzeGameBatchAsync,
  selectAiMoveAsync,
  warmupStockfishEngine,
} from "@/lib/chess-worker-client";
import {
  computeBotDelayMs,
  formatClockMs,
  getTimeControlPreset,
  TIME_CONTROL_PRESETS,
  TimeControlId,
} from "@/lib/time-controls";
import { detectOpening } from "@/lib/openings";
import { buildAnnotatedPgn } from "@/lib/pgn-exporter";
import { localizeTimeControlLabel } from "@/lib/i18n";
import { useLanguage } from "@/components/LanguageProvider";
import { useSession } from "@/components/SessionProvider";
import { PostGameReportPanel } from "@/components/PostGameReportPanel";
import type {
  GameResult,
  MoveTelemetry,
  PlayerColor,
} from "@/types/chess";

const AI_LEVELS = [
  {
    level: 1,
    nameEn: "Level 1: Novice",
    nameFr: "Niveau 1 : Novice",
    elo: "~850 ELO",
    descEn: "Plays fast, makes frequent tactical slips",
    descFr: "Joue vite, commet des erreurs tactiques",
  },
  {
    level: 2,
    nameEn: "Level 2: Amateur",
    nameFr: "Niveau 2 : Amateur",
    elo: "~1150 ELO",
    descEn: "Follows basic opening principles",
    descFr: "Connaît les principes de base",
  },
  {
    level: 3,
    nameEn: "Level 3: Club Player",
    nameFr: "Niveau 3 : Joueur de Club",
    elo: "~1450 ELO",
    descEn: "Solid opening repertoire and tactical awareness",
    descFr: "Répertoire d'ouvertures et tactique solide",
  },
  {
    level: 4,
    nameEn: "Level 4: Advanced",
    nameFr: "Niveau 4 : Avancé",
    elo: "~1750 ELO",
    descEn: "Multi-move calculation and pawn structure",
    descFr: "Calcul multi-coups et structure de pions",
  },
  {
    level: 5,
    nameEn: "Level 5: Tactical Master",
    nameFr: "Niveau 5 : Maître Tactique",
    elo: "~2050 ELO",
    descEn: "Maximum tactical accuracy with zero mercy",
    descFr: "Précision maximale sans concession",
  },
];

interface RawRecordedMove {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  timeSpentMs: number;
}

export default function PlayArenaPage() {
  const { user, refreshSession } = useSession();
  const { locale, tx } = useLanguage();

  useEffect(() => {
    warmupStockfishEngine();
  }, []);

  const [chess] = useState<Chess>(() => new Chess());
  const [fen, setFen] = useState<string>(chess.fen());
  const [playerColor, setPlayerColor] = useState<PlayerColor>("w");
  const [aiLevel, setAiLevel] = useState<number>(3);
  const [timeControlId, setTimeControlId] =
    useState<TimeControlId>("blitz_3_2");
  const [whiteClockMs, setWhiteClockMs] = useState<number>(180_000);
  const [blackClockMs, setBlackClockMs] = useState<number>(180_000);
  const [boardOrientation, setBoardOrientation] = useState<"white" | "black">(
    "white"
  );

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [legalTargets, setLegalTargets] = useState<Square[]>([]);
  const [lastMoveSquares, setLastMoveSquares] = useState<{
    from: Square;
    to: Square;
  } | null>(null);

  // Raw moves recorded silently during the game (no bias/eval shown while playing)
  const [rawMoves, setRawMoves] = useState<RawRecordedMove[]>([]);
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [aiThinking, setAiThinking] = useState<boolean>(false);

  // Post-game analysis state (only computed and revealed once gameStatus.over === true)
  const [telemetry, setTelemetry] = useState<MoveTelemetry[]>([]);
  const [evalWhiteCp, setEvalWhiteCp] = useState<number>(15);
  const [inspectPly, setInspectPly] = useState<number | null>(null);
  const [filterErrorsOnly, setFilterErrorsOnly] = useState<boolean>(false);

  const [gameStatus, setGameStatus] = useState<{
    over: boolean;
    result: GameResult;
    reason: string;
  }>({ over: false, result: "*", reason: "" });

  const [savingGame, setSavingGame] = useState<boolean>(false);
  const [savedGameId, setSavedGameId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const turnStartTimestampRef = useRef<number>(0);
  const aiTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const rawMovesRef = useRef<RawRecordedMove[]>([]);

  useEffect(() => {
    turnStartTimestampRef.current = Date.now();
  }, []);

  useEffect(() => {
    rawMovesRef.current = rawMoves;
  }, [rawMoves]);

  const activeTimeControl = useMemo(
    () => getTimeControlPreset(timeControlId),
    [timeControlId]
  );
  const isClockEnabled = activeTimeControl.initialMs > 0;
  const activeTurnColor = chess.turn() as PlayerColor;
  const aiColor: PlayerColor = playerColor === "w" ? "b" : "w";
  const playerClockMs = playerColor === "w" ? whiteClockMs : blackClockMs;
  const aiClockMs = aiColor === "w" ? whiteClockMs : blackClockMs;

  const currentOpening = useMemo(() => detectOpening(movesSan), [movesSan]);
  const postGameSummary = useMemo(
    () => computeGameSummaryStats(telemetry, playerColor, movesSan),
    [telemetry, playerColor, movesSan]
  );

  const movePairs = useMemo(() => {
    const pairs: Array<{
      moveNumber: number;
      white?: RawRecordedMove;
      black?: RawRecordedMove;
    }> = [];
    for (let i = 0; i < rawMoves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: rawMoves[i],
        black: rawMoves[i + 1],
      });
    }
    return pairs;
  }, [rawMoves]);

  const runPostGameAnalysisAndSave = useCallback(
    async (
      finalPgn: string,
      finalResult: GameResult,
      recordedRawMoves: RawRecordedMove[]
    ) => {
      const computedTelemetry = await analyzeGameBatchAsync(
        recordedRawMoves,
        1
      );

      setTelemetry(computedTelemetry);
      const lastEval =
        computedTelemetry[computedTelemetry.length - 1]?.evalAfterCp ??
        evaluateBoardWhiteCp(chess);
      setEvalWhiteCp(lastEval);
      setInspectPly(computedTelemetry.length);

      if (computedTelemetry.length < 4 || savedGameId || savingGame) return;

      setSavingGame(true);
      setSaveError(null);
      try {
        const res = await fetch("/api/games", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            pgn: finalPgn,
            playerColor,
            result: finalResult,
            source: "versus_ai",
            aiLevel,
            moveMetrics: computedTelemetry,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSaveError(data.error || "Erreur lors de la sauvegarde");
        } else if (data.game?.id) {
          setSavedGameId(data.game.id);
          await refreshSession();
        }
      } catch {
        setSaveError("Erreur réseau lors de la sauvegarde de la partie.");
      } finally {
        setSavingGame(false);
      }
    },
    [aiLevel, chess, playerColor, refreshSession, savedGameId, savingGame]
  );

  const checkAndHandleGameOver = useCallback(
    (updatedRawMoves: RawRecordedMove[]) => {
      if (!chess.isGameOver()) return false;

      let result: GameResult = "1/2-1/2";
      let reason = "Partie nulle";

      if (chess.isCheckmate()) {
        const winner = chess.turn() === "w" ? "b" : "w";
        result = winner === "w" ? "1-0" : "0-1";
        reason =
          winner === playerColor
            ? "Échec et mat ! Victoire contre l'IA."
            : "Échec et mat ! L'ordinateur l'emporte.";
      } else if (chess.isStalemate()) {
        reason = "Nulle par pat";
      } else if (chess.isThreefoldRepetition()) {
        reason = "Nulle par triple répétition";
      } else if (chess.isInsufficientMaterial()) {
        reason = "Nulle par matériel insuffisant";
      }

      setGameStatus({ over: true, result, reason });
      runPostGameAnalysisAndSave(chess.pgn(), result, updatedRawMoves);
      return true;
    },
    [chess, playerColor, runPostGameAnalysisAndSave]
  );

  const triggerAiTurn = useCallback(
    (currentRawMoves: RawRecordedMove[], currentMovesSan: string[]) => {
      if (chess.isGameOver() || chess.turn() === playerColor) return;
      setAiThinking(true);

      const ply = currentMovesSan.length + 1;
      const speedByLevel = 45 + aiLevel * 9;
      const delayMs = computeBotDelayMs(speedByLevel, ply, aiClockMs);

      aiTimeoutRef.current = setTimeout(async () => {
        const fenBefore = chess.fen();
        const currentAiColor = chess.turn() as PlayerColor;
        const aiDecision = await selectAiMoveAsync(
          fenBefore,
          aiLevel,
          currentMovesSan
        );

        if (!aiDecision) {
          setAiThinking(false);
          return;
        }

        const moveObj = chess.move(aiDecision.san);
        if (moveObj) {
          const fenAfter = chess.fen();
          const aiRaw: RawRecordedMove = {
            ply,
            moveNumber: Math.ceil(ply / 2),
            color: currentAiColor,
            san: moveObj.san,
            uci: aiDecision.uci,
            fenBefore,
            fenAfter,
            timeSpentMs: delayMs,
          };

          const nextRawMoves = [...currentRawMoves, aiRaw];
          const nextSan = [...currentMovesSan, moveObj.san];

          if (isClockEnabled && activeTimeControl.incrementMs > 0) {
            if (currentAiColor === "w") {
              setWhiteClockMs((prev) => prev + activeTimeControl.incrementMs);
            } else {
              setBlackClockMs((prev) => prev + activeTimeControl.incrementMs);
            }
          }

          setFen(fenAfter);
          setLastMoveSquares({ from: moveObj.from, to: moveObj.to });
          setRawMoves(nextRawMoves);
          setMovesSan(nextSan);
          turnStartTimestampRef.current = Date.now();
          checkAndHandleGameOver(nextRawMoves);
        }
        setAiThinking(false);
      }, delayMs);
    },
    [
      activeTimeControl.incrementMs,
      aiClockMs,
      aiLevel,
      checkAndHandleGameOver,
      chess,
      isClockEnabled,
      playerColor,
    ]
  );

  const startNewGame = useCallback(
    (
      chosenColor: PlayerColor,
      chosenLevel: number,
      chosenTimeControl: TimeControlId = timeControlId
    ) => {
      if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
      const preset = getTimeControlPreset(chosenTimeControl);
      chess.reset();
      setFen(chess.fen());
      setPlayerColor(chosenColor);
      setBoardOrientation(chosenColor === "w" ? "white" : "black");
      setAiLevel(chosenLevel);
      setTimeControlId(chosenTimeControl);
      setWhiteClockMs(preset.initialMs);
      setBlackClockMs(preset.initialMs);
      setSelectedSquare(null);
      setLegalTargets([]);
      setLastMoveSquares(null);
      setRawMoves([]);
      setTelemetry([]);
      setMovesSan([]);
      setEvalWhiteCp(15);
      setInspectPly(null);
      setAiThinking(false);
      setGameStatus({ over: false, result: "*", reason: "" });
      setSavedGameId(null);
      setSaveError(null);
      turnStartTimestampRef.current = Date.now();

      if (chosenColor === "b") {
        setTimeout(async () => {
          const fenBefore = chess.fen();
          const aiDecision = await selectAiMoveAsync(
            fenBefore,
            chosenLevel,
            []
          );
          if (aiDecision) {
            const m = chess.move(aiDecision.san);
            if (m) {
              const fenAfter = chess.fen();
              const aiRaw: RawRecordedMove = {
                ply: 1,
                moveNumber: 1,
                color: "w",
                san: m.san,
                uci: aiDecision.uci,
                fenBefore,
                fenAfter,
                timeSpentMs: 380,
              };
              setFen(fenAfter);
              setLastMoveSquares({ from: m.from, to: m.to });
              setRawMoves([aiRaw]);
              setMovesSan([m.san]);
              turnStartTimestampRef.current = Date.now();
            }
          }
        }, 120);
      }
    },
    [chess, timeControlId]
  );

  // Live 100ms Chess Clock Countdown & Flag Detection
  useEffect(() => {
    if (!isClockEnabled || gameStatus.over || movesSan.length === 0) return;

    const interval = setInterval(() => {
      const turn = chess.turn() as PlayerColor;
      if (turn === "w") {
        setWhiteClockMs((prev) => {
          if (prev <= 100) {
            clearInterval(interval);
            if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
            setAiThinking(false);
            const result: GameResult = "0-1";
            const reason =
              playerColor === "w"
                ? tx(
                    "Time expired! The AI wins on the clock.",
                    "Temps écoulé au cadran ! L'IA remporte la partie au temps."
                  )
                : tx(
                    "AI flagged! You win on time.",
                    "Temps écoulé pour l'IA ! Victoire au temps."
                  );
            setGameStatus({ over: true, result, reason });
            runPostGameAnalysisAndSave(
              chess.pgn(),
              result,
              rawMovesRef.current
            );
            return 0;
          }
          return prev - 100;
        });
      } else {
        setBlackClockMs((prev) => {
          if (prev <= 100) {
            clearInterval(interval);
            if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
            setAiThinking(false);
            const result: GameResult = "1-0";
            const reason =
              playerColor === "b"
                ? tx(
                    "Time expired! The AI wins on the clock.",
                    "Temps écoulé au cadran ! L'IA remporte la partie au temps."
                  )
                : tx(
                    "AI flagged! You win on time.",
                    "Temps écoulé pour l'IA ! Victoire au temps."
                  );
            setGameStatus({ over: true, result, reason });
            runPostGameAnalysisAndSave(
              chess.pgn(),
              result,
              rawMovesRef.current
            );
            return 0;
          }
          return prev - 100;
        });
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    chess,
    gameStatus.over,
    isClockEnabled,
    movesSan.length,
    playerColor,
    runPostGameAnalysisAndSave,
    tx,
  ]);

  useEffect(() => {
    return () => {
      if (aiTimeoutRef.current) clearTimeout(aiTimeoutRef.current);
    };
  }, []);

  const executePlayerMove = (
    sourceSquare: Square,
    targetSquare: Square,
    piece?: string
  ): boolean => {
    if (gameStatus.over || aiThinking || chess.turn() !== playerColor) {
      return false;
    }

    const fenBefore = chess.fen();
    const timeSpentMs = Math.max(
      150,
      Date.now() - turnStartTimestampRef.current
    );

    const promoChar = piece?.[1]?.toLowerCase();
    const promotion: "q" | "r" | "n" | "b" =
      promoChar === "r" || promoChar === "n" || promoChar === "b"
        ? promoChar
        : "q";

    let moveAttempt: ReturnType<typeof chess.move> | null = null;
    try {
      moveAttempt = chess.move({
        from: sourceSquare,
        to: targetSquare,
        promotion,
      });
    } catch {
      return false;
    }

    if (!moveAttempt) return false;

    const fenAfter = chess.fen();
    const ply = movesSan.length + 1;
    const playerRaw: RawRecordedMove = {
      ply,
      moveNumber: Math.ceil(ply / 2),
      color: playerColor,
      san: moveAttempt.san,
      uci: `${moveAttempt.from}${moveAttempt.to}${moveAttempt.promotion ?? ""}`,
      fenBefore,
      fenAfter,
      timeSpentMs,
    };

    const nextRawMoves = [...rawMoves, playerRaw];
    const nextMovesSan = [...movesSan, moveAttempt.san];

    if (isClockEnabled && activeTimeControl.incrementMs > 0) {
      if (playerColor === "w") {
        setWhiteClockMs((prev) => prev + activeTimeControl.incrementMs);
      } else {
        setBlackClockMs((prev) => prev + activeTimeControl.incrementMs);
      }
    }

    setFen(fenAfter);
    setSelectedSquare(null);
    setLegalTargets([]);
    setLastMoveSquares({ from: moveAttempt.from, to: moveAttempt.to });
    setRawMoves(nextRawMoves);
    setMovesSan(nextMovesSan);

    const ended = checkAndHandleGameOver(nextRawMoves);
    if (!ended) {
      triggerAiTurn(nextRawMoves, nextMovesSan);
    }

    return true;
  };

  const handleSquareClick = (square: Square) => {
    if (gameStatus.over || aiThinking || chess.turn() !== playerColor) return;

    if (selectedSquare && legalTargets.includes(square)) {
      executePlayerMove(selectedSquare, square);
      return;
    }

    const piece = chess.get(square);
    if (piece && piece.color === playerColor) {
      setSelectedSquare(square);
      const moves = chess.moves({ square, verbose: true });
      setLegalTargets(moves.map((m) => m.to as Square));
    } else {
      setSelectedSquare(null);
      setLegalTargets([]);
    }
  };

  const handleResignOrConclude = async () => {
    if (gameStatus.over) return;
    if (movesSan.length < 4) {
      startNewGame(playerColor, aiLevel);
      return;
    }

    const finalEvalWhite = evaluateBoardWhiteCp(chess);
    const playerPerspective =
      playerColor === "w" ? finalEvalWhite : -finalEvalWhite;
    let finalResult: GameResult = "1/2-1/2";
    if (playerPerspective >= 120) {
      finalResult = playerColor === "w" ? "1-0" : "0-1";
    } else if (playerPerspective <= -120) {
      finalResult = playerColor === "w" ? "0-1" : "1-0";
    }

    setGameStatus({
      over: true,
      result: finalResult,
      reason: tx(
        "Game concluded: Post-game analysis unlocked!",
        "Partie terminée : Analyse post-partie débloquée !"
      ),
    });
    await runPostGameAnalysisAndSave(chess.pgn(), finalResult, rawMoves);
  };

  const customSquareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (lastMoveSquares) {
      styles[lastMoveSquares.from] = {
        backgroundColor: "rgba(16, 185, 129, 0.22)",
      };
      styles[lastMoveSquares.to] = {
        backgroundColor: "rgba(16, 185, 129, 0.34)",
      };
    }
    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: "rgba(245, 158, 11, 0.4)",
      };
    }
    for (const sq of legalTargets) {
      const hasPiece = Boolean(chess.get(sq));
      styles[sq] = hasPiece
        ? {
            background:
              "radial-gradient(circle, transparent 58%, rgba(244, 63, 94, 0.65) 62%)",
          }
        : {
            background:
              "radial-gradient(circle, rgba(16, 185, 129, 0.65) 22%, transparent 25%)",
          };
    }
    return styles;
  }, [chess, lastMoveSquares, legalTargets, selectedSquare]);

  const whiteBarPercent = useMemo(() => {
    const clamped = Math.max(-1000, Math.min(1000, evalWhiteCp));
    return Math.round(50 + (clamped / 1000) * 46);
  }, [evalWhiteCp]);

  const formattedEval = useMemo(() => {
    if (Math.abs(evalWhiteCp) >= 9000) return "MAT";
    const pawns = (evalWhiteCp / 100).toFixed(1);
    return evalWhiteCp > 0 ? `+${pawns}` : pawns;
  }, [evalWhiteCp]);

  const handleInspectMoveOnBoard = useCallback(
    (moveItem: MoveTelemetry) => {
      if (!gameStatus.over) return;
      setInspectPly(moveItem.ply);
      setFen(moveItem.fenAfter);
      setEvalWhiteCp(moveItem.evalAfterCp);
      if (moveItem.uci && moveItem.uci.length >= 4) {
        setLastMoveSquares({
          from: moveItem.uci.slice(0, 2) as Square,
          to: moveItem.uci.slice(2, 4) as Square,
        });
      }
    },
    [gameStatus.over]
  );

  const stepInspectPly = useCallback(
    (targetPly: number) => {
      if (!gameStatus.over || telemetry.length === 0) return;
      const clamped = Math.max(0, Math.min(telemetry.length, targetPly));
      if (clamped === 0) {
        setInspectPly(0);
        setFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
        setEvalWhiteCp(15);
        setLastMoveSquares(null);
        return;
      }
      const moveItem = telemetry[clamped - 1];
      if (moveItem) {
        handleInspectMoveOnBoard(moveItem);
      }
    },
    [gameStatus.over, handleInspectMoveOnBoard, telemetry]
  );

  useEffect(() => {
    if (!gameStatus.over || telemetry.length === 0) return;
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
        stepInspectPly((inspectPly ?? telemetry.length) - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepInspectPly((inspectPly ?? telemetry.length) + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gameStatus.over, inspectPly, stepInspectPly, telemetry.length]);

  const inspectedMove = useMemo(() => {
    if (!gameStatus.over || !inspectPly || inspectPly <= 0) return null;
    return telemetry[inspectPly - 1] ?? null;
  }, [gameStatus.over, inspectPly, telemetry]);

  const inspectedComparison = useMemo(() => {
    if (!inspectedMove) return null;
    return resolveMoveComparison(inspectedMove);
  }, [inspectedMove]);

  const customArrows = useMemo(() => {
    if (!gameStatus.over || !inspectedComparison) return [];
    const arrows: Array<[Square, Square, string?]> = [];
    if (inspectedComparison.isSuboptimal) {
      arrows.push([
        inspectedComparison.playedFrom,
        inspectedComparison.playedTo,
        "rgba(244, 63, 94, 0.85)",
      ]);
      arrows.push([
        inspectedComparison.bestFrom,
        inspectedComparison.bestTo,
        "rgba(16, 185, 129, 0.92)",
      ]);
    } else {
      arrows.push([
        inspectedComparison.playedFrom,
        inspectedComparison.playedTo,
        "rgba(16, 185, 129, 0.75)",
      ]);
    }
    return arrows;
  }, [gameStatus.over, inspectedComparison]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      {/* Top Arena Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-arena-900 p-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold text-white">
              {tx("AI Calibration Arena", "Arène de Calibration contre l'IA")}
            </h1>
            {gameStatus.over && (
              <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                {currentOpening.name}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            {gameStatus.over
              ? tx(
                  "Post-game report: inspect the eval bar and engine feedback for every move.",
                  "Bilan post-partie : inspecte la barre d'évaluation et l'analyse de chacun de tes coups."
                )
              : tx(
                  "Real match conditions: evaluation and move analysis stay hidden until the game ends.",
                  "Conditions réelles : l'évaluation et l'analyse des coups sont masquées jusqu'à la fin de la partie."
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={timeControlId}
            onChange={(e) => {
              const nextTc = e.target.value as TimeControlId;
              startNewGame(playerColor, aiLevel, nextTc);
            }}
            className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 font-mono text-xs font-semibold text-emerald-300 focus:border-emerald-600 focus:outline-none"
            title={tx("Time control", "Cadence de la pendule")}
          >
            {TIME_CONTROL_PRESETS.map((tc) => (
              <option key={tc.id} value={tc.id}>
                {localizeTimeControlLabel(tc.label, locale)}
              </option>
            ))}
          </select>

          <select
            value={aiLevel}
            onChange={(e) => setAiLevel(Number(e.target.value))}
            className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 text-xs font-semibold text-slate-200 focus:border-emerald-600 focus:outline-none"
          >
            {AI_LEVELS.map((l) => (
              <option key={l.level} value={l.level}>
                {locale === "fr" ? l.nameFr : l.nameEn} ({l.elo})
              </option>
            ))}
          </select>

          <div className="flex rounded-md border border-slate-700 bg-arena-950 p-0.5">
            <button
              type="button"
              onClick={() => startNewGame("w", aiLevel, timeControlId)}
              className={`rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                playerColor === "w"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tx("White", "Blancs")}
            </button>
            <button
              type="button"
              onClick={() => startNewGame("b", aiLevel, timeControlId)}
              className={`rounded px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                playerColor === "b"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tx("Black", "Noirs")}
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setBoardOrientation((prev) =>
                prev === "white" ? "black" : "white"
              )
            }
            className="rounded-md border border-slate-700 bg-arena-950 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            title={tx("Flip board", "Retourner l'échiquier")}
          >
            {tx("Flip", "Inverser")}
          </button>

          <button
            type="button"
            onClick={() => startNewGame(playerColor, aiLevel, timeControlId)}
            className="rounded-md bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            {tx("New Game", "Nouvelle Partie")}
          </button>
        </div>
      </div>

      {/* Main Arena Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left / Center: Chessboard */}
        <div className="lg:col-span-7 flex flex-col items-center">
          <div className="w-full max-w-[560px]">
            {/* Opponent Header Bar */}
            <div className="mb-2.5 flex items-center justify-between rounded-xl border border-slate-800 bg-arena-900 px-4 py-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white">
                    {tx("P-Chess Engine", "Moteur P-Chess")}{" "}
                    {(() => {
                      const found = AI_LEVELS.find((l) => l.level === aiLevel);
                      return found
                        ? locale === "fr"
                          ? found.nameFr
                          : found.nameEn
                        : "";
                    })()}
                  </span>
                  {aiThinking && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {tx("AI thinking...", "Tour de l'IA...")}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {(() => {
                    const found = AI_LEVELS.find((l) => l.level === aiLevel);
                    return found
                      ? locale === "fr"
                        ? found.descFr
                        : found.descEn
                      : "";
                  })()}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {isClockEnabled && (
                  <div
                    className={`rounded-md border px-3 py-1.5 font-mono text-sm font-bold tracking-wider transition-colors ${
                      !gameStatus.over && activeTurnColor === aiColor
                        ? aiClockMs < 20_000
                          ? "border-rose-500/50 bg-rose-500/15 text-rose-300"
                          : "border-slate-600 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-arena-950 text-slate-400"
                    }`}
                  >
                    {formatClockMs(aiClockMs)}
                  </div>
                )}

                {gameStatus.over ? (
                  <span className="rounded-md bg-arena-950 px-2.5 py-1 font-mono text-xs font-bold text-emerald-300 border border-slate-700">
                    {tx("Eval:", "Éval :")} {formattedEval}
                  </span>
                ) : (
                  <span className="rounded-md bg-arena-950 px-2.5 py-1 text-[11px] font-medium text-slate-400 border border-slate-800">
                    {tx("Unassisted", "Sans assistance")}
                  </span>
                )}
              </div>
            </div>

            {/* Board + Post-Game Vertical Eval Bar Container */}
            <div className="flex gap-3 items-stretch">
              {gameStatus.over && (
                <div className="w-6 rounded-lg overflow-hidden border border-slate-800 bg-slate-900 flex flex-col justify-between relative select-none">
                  <div
                    className="w-full bg-slate-900 transition-all duration-200"
                    style={{ height: `${100 - whiteBarPercent}%` }}
                  />
                  <div
                    className="w-full bg-emerald-400/90 transition-all duration-200"
                    style={{ height: `${whiteBarPercent}%` }}
                  />
                  <span className="absolute top-1.5 inset-x-0 text-center text-[9px] font-bold text-slate-300">
                    {tx("B", "N")}
                  </span>
                  <span className="absolute bottom-1.5 inset-x-0 text-center text-[9px] font-bold text-slate-950">
                    {tx("W", "B")}
                  </span>
                </div>
              )}

              <div className="flex-1 overflow-hidden rounded-xl border border-slate-800 bg-arena-900">
                <Chessboard
                  id="PChessArenaBoard"
                  position={fen}
                  boardOrientation={boardOrientation}
                  arePiecesDraggable={!gameStatus.over}
                  onPieceDrop={(sourceSquare, targetSquare, piece) =>
                    executePlayerMove(
                      sourceSquare as Square,
                      targetSquare as Square,
                      piece
                    )
                  }
                  onSquareClick={(square) =>
                    handleSquareClick(square as Square)
                  }
                  customSquareStyles={customSquareStyles}
                  customArrows={customArrows}
                  customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
                  customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
                  animationDuration={75}
                />
              </div>
            </div>

            {/* Player Footer Bar */}
            <div className="mt-2.5 flex items-center justify-between rounded-xl border border-slate-800 bg-arena-900 px-4 py-2.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-arena-950 text-emerald-300 border border-slate-700 font-bold text-sm">
                  {playerColor === "w" ? "♔" : "♚"}
                </div>
                <div>
                  <span className="text-xs font-bold text-white">
                    {user?.displayName ?? tx("Player", "Joueur")} (
                    {tx("You", "Toi")})
                  </span>
                  <p className="font-mono text-[11px] text-slate-400">
                    {Math.ceil(movesSan.length / 2)}{" "}
                    {tx(
                      Math.ceil(movesSan.length / 2) === 1
                        ? "move played"
                        : "moves played",
                      Math.ceil(movesSan.length / 2) > 1
                        ? "coups joués"
                        : "coup joué"
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {!gameStatus.over && movesSan.length >= 4 && (
                  <button
                    type="button"
                    onClick={handleResignOrConclude}
                    disabled={savingGame}
                    className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
                  >
                    {tx("Finish & Analyze", "Terminer & Analyser la partie")}
                  </button>
                )}

                {!gameStatus.over && movesSan.length > 0 && movesSan.length < 4 && (
                  <button
                    type="button"
                    onClick={handleResignOrConclude}
                    className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white"
                  >
                    {tx("Restart", "Recommencer")}
                  </button>
                )}

                {isClockEnabled && (
                  <div
                    className={`rounded-md border px-3.5 py-1.5 font-mono text-base font-bold tracking-wider transition-colors ${
                      !gameStatus.over && activeTurnColor === playerColor
                        ? playerClockMs < 20_000
                          ? "border-rose-500/50 bg-rose-500/20 text-rose-300"
                          : "border-slate-600 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-arena-950 text-slate-400"
                    }`}
                  >
                    {formatClockMs(playerClockMs)}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel: Neutral Move Sheet DURING Game | Full Style & Move Analysis AFTER Game */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {!gameStatus.over ? (
            <>
              <div className="rounded-xl border border-slate-800 bg-arena-900 p-5">
                <h2 className="text-sm font-bold text-white">
                  {tx(
                    "Natural Calibration Mode (Bias-Free)",
                    "Mode Calibration Naturelle (Sans Biais)"
                  )}
                </h2>
                <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                  {tx(
                    "To faithfully model your real chess style, the evaluation bar and move feedback (best moves, inaccuracies, blunders) stay ",
                    "Pour cloner fidèlement ton vrai style de jeu, la barre d'évaluation et l'analyse des coups (meilleur coup, imprécisions, gaffes) sont "
                  )}
                  <strong className="text-slate-200">
                    {tx("hidden during the game", "masquées pendant la partie")}
                  </strong>
                  {tx(
                    " and unlock as soon as the match finishes.",
                    " et s'afficheront dès la fin du match."
                  )}
                </p>
              </div>

              <div className="flex-1 flex flex-col rounded-xl border border-slate-800 bg-arena-900 p-5 min-h-[360px] max-h-[460px]">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <h3 className="text-sm font-bold text-white">
                    {tx("Score Sheet (PGN Notation)", "Feuille de Partie (Notation PGN)")}
                  </h3>
                  <span className="font-mono text-xs text-slate-400">
                    {movePairs.length}{" "}
                    {tx(
                      movePairs.length === 1 ? "move" : "moves",
                      movePairs.length > 1 ? "coups" : "coup"
                    )}
                  </span>
                </div>

                {movePairs.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-500">
                    <p className="text-xs">
                      {tx(
                        "Play your first move on the board. Once you have played at least 2 full moves, you can finish the game anytime to unlock the full analysis report.",
                        "Joue ton premier coup sur l'échiquier. Dès que tu as joué au moins 2 coups complets, tu peux conclure la partie à tout moment pour lancer le bilan d'analyse."
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 flex-1 overflow-y-auto space-y-1.5 pr-1">
                    {movePairs.map((pair) => (
                      <div
                        key={pair.moveNumber}
                        className="grid grid-cols-12 items-center rounded-lg bg-arena-950 px-3 py-2 text-xs border border-slate-800"
                      >
                        <span className="col-span-2 font-mono text-slate-500">
                          {pair.moveNumber}.
                        </span>
                        <div className="col-span-5 flex items-center justify-between pr-3">
                          <span className="font-mono font-bold text-white">
                            {pair.white?.san ?? ""}
                          </span>
                          {pair.white && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {(pair.white.timeSpentMs / 1000).toFixed(1)}s
                            </span>
                          )}
                        </div>
                        <div className="col-span-5 flex items-center justify-between pl-3 border-l border-slate-800">
                          <span className="font-mono font-bold text-slate-200">
                            {pair.black?.san ?? "..."}
                          </span>
                          {pair.black && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {(pair.black.timeSpentMs / 1000).toFixed(1)}s
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <PostGameReportPanel
              gameStatus={gameStatus}
              savingGame={savingGame}
              savedGameId={savedGameId}
              saveError={saveError}
              gamesCount={user?.gamesCount ?? 1}
              playerColor={playerColor}
              postGameSummary={postGameSummary}
              telemetry={telemetry}
              inspectPly={inspectPly}
              filterErrorsOnly={filterErrorsOnly}
              onToggleFilterErrors={() => setFilterErrorsOnly((v) => !v)}
              onStepInspectPly={stepInspectPly}
              onSelectMove={handleInspectMoveOnBoard}
              onPlayAgain={() => startNewGame(playerColor, aiLevel)}
              onExportPgn={() => {
                const annotated = buildAnnotatedPgn({
                  pgn: chess.pgn(),
                  openingName: currentOpening.name,
                  playerColor,
                  result: gameStatus.result,
                  playerName: user?.displayName,
                  opponentName: `Moteur P-Chess Niv.${aiLevel}`,
                  moveMetrics: telemetry,
                });
                const blob = new Blob([annotated], {
                  type: "application/x-chess-pgn",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "pchess-arena-annotated.pgn";
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
