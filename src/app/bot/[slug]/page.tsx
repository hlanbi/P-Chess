"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Chess, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { useSession } from "@/components/SessionProvider";
import { useLanguage } from "@/components/LanguageProvider";
import {
  PublicBotData,
  PublicChallengeSidebar,
} from "@/components/PublicChallengeSidebar";
import {
  localizeArchetype,
  localizeArchetypeSubtitle,
  localizeBotName,
  localizeCloneDecisionCommentary,
  localizeTimeControlLabel,
} from "@/lib/i18n";
import type { CloneMoveDecision } from "@/lib/clone-engine";
import {
  computeGameSummaryStats,
  evaluateBoardWhiteCp,
} from "@/lib/chess-engine";
import {
  analyzeSingleMoveAsync,
  selectCloneMoveAsync,
  warmupStockfishEngine,
} from "@/lib/chess-worker-client";
import { buildAnnotatedPgn } from "@/lib/pgn-exporter";
import {
  computeBotDelayMs,
  formatClockMs,
  getTimeControlPreset,
  TIME_CONTROL_PRESETS,
  TimeControlId,
} from "@/lib/time-controls";
import type {
  GameResult,
  GameSummaryStats,
  MoveTelemetry,
  PlayerColor,
  StyleVector,
} from "@/types/chess";

export default function PublicBotChallengePage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug ?? "";
  const { user } = useSession();
  const { locale, tx } = useLanguage();

  const [bot, setBot] = useState<PublicBotData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const [customChallengerName, setCustomChallengerName] = useState<
    string | null
  >(null);
  const challengerName =
    customChallengerName ??
    user?.displayName ??
    tx("Challenger", "Ami Challenger");
  const [challengerColor, setChallengerColor] = useState<PlayerColor>("w");
  const [timeControlId, setTimeControlId] =
    useState<TimeControlId>("blitz_3_2");
  const [whiteClockMs, setWhiteClockMs] = useState<number>(180_000);
  const [blackClockMs, setBlackClockMs] = useState<number>(180_000);

  const [chess] = useState<Chess>(() => new Chess());
  const [fen, setFen] = useState<string>(chess.fen());
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [legalSq, setLegalSq] = useState<Square[]>([]);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(
    null
  );
  const [evalWhiteCp, setEvalWhiteCp] = useState<number>(15);
  const [cloneThinking, setCloneThinking] = useState<boolean>(false);
  const [cloneDecision, setCloneDecision] = useState<CloneMoveDecision | null>(
    null
  );
  const [speechBubble, setSpeechBubble] = useState<string>("");

  const [challengerTelemetry, setChallengerTelemetry] = useState<
    MoveTelemetry[]
  >([]);
  const [movesSan, setMovesSan] = useState<string[]>([]);

  const [matchResult, setMatchResult] = useState<{
    over: boolean;
    outcome: "win" | "loss" | "draw" | null;
    reason: string;
  }>({ over: false, outcome: null, reason: "" });

  const [submittingMatch, setSubmittingMatch] = useState<boolean>(false);
  const [submittedMatchId, setSubmittedMatchId] = useState<string | null>(null);

  const turnTimestampRef = useRef<number>(0);
  const cloneTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const telemetryRef = useRef<MoveTelemetry[]>([]);
  const movesSanRef = useRef<string[]>([]);

  useEffect(() => {
    turnTimestampRef.current = Date.now();
    warmupStockfishEngine();
  }, []);

  useEffect(() => {
    telemetryRef.current = challengerTelemetry;
  }, [challengerTelemetry]);

  useEffect(() => {
    movesSanRef.current = movesSan;
  }, [movesSan]);

  const activeTimeControl = useMemo(
    () => getTimeControlPreset(timeControlId),
    [timeControlId]
  );
  const isClockEnabled = activeTimeControl.initialMs > 0;
  const activeTurnColor = chess.turn() as PlayerColor;
  const botColor: PlayerColor = challengerColor === "w" ? "b" : "w";
  const challengerClockMs =
    challengerColor === "w" ? whiteClockMs : blackClockMs;
  const botClockMs = botColor === "w" ? whiteClockMs : blackClockMs;

  const fetchPublicBot = useCallback(async () => {
    if (!slug) return;
    try {
      const res = await fetch(`/api/bots/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.bot) {
        setNotFoundError(
          data.error || tx("Clone not found", "Clone introuvable")
        );
      } else {
        setBot(data.bot);
        if (locale === "fr" && data.bot.personaConfig?.quotes?.greeting?.[0]) {
          setSpeechBubble(data.bot.personaConfig.quotes.greeting[0]);
        } else {
          setSpeechBubble(
            `Ready to face ${localizeBotName(data.bot.botName, "en")}? Make your opening move.`
          );
        }
      }
    } catch {
      setNotFoundError(
        tx(
          "Unable to load this AI Clone.",
          "Impossible de charger ce Clone IA."
        )
      );
    } finally {
      setLoading(false);
    }
  }, [locale, slug, tx]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    fetch(`/api/bots/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data.bot) {
          setNotFoundError(
            data.error || tx("Clone not found", "Clone introuvable")
          );
        } else {
          setBot(data.bot);
          if (locale === "fr" && data.bot.personaConfig?.quotes?.greeting?.[0]) {
            setSpeechBubble(data.bot.personaConfig.quotes.greeting[0]);
          } else {
            setSpeechBubble(
              `Ready to face ${localizeBotName(data.bot.botName, "en")}? Make your opening move.`
            );
          }
        }
      })
      .catch(() => {
        if (active) {
          setNotFoundError(
            tx(
              "Unable to load this AI Clone.",
              "Impossible de charger ce Clone IA."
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
  }, [locale, slug, tx]);

  const challengerSummary = useMemo<GameSummaryStats | null>(() => {
    if (!matchResult.over) return null;
    const ownMoves = challengerTelemetry.filter(
      (m) => m.color === challengerColor
    );
    if (ownMoves.length === 0) return null;
    return computeGameSummaryStats(
      challengerTelemetry,
      challengerColor,
      movesSan
    );
  }, [challengerColor, challengerTelemetry, matchResult.over, movesSan]);

  const challengerLiveStyle = useMemo<Partial<StyleVector> | null>(() => {
    if (!challengerSummary) return null;
    return {
      aggression: challengerSummary.aggressionScore,
      solidity: challengerSummary.solidityScore,
      precision: challengerSummary.accuracyPercent,
      complexity: challengerSummary.complexityScore,
      speed: challengerSummary.speedScore,
    };
  }, [challengerSummary]);

  const handleExportChallengePgn = useCallback(() => {
    if (!bot || challengerTelemetry.length === 0) return;

    let resultTag: GameResult = "*";
    if (matchResult.outcome === "win") {
      resultTag = challengerColor === "w" ? "1-0" : "0-1";
    } else if (matchResult.outcome === "loss") {
      resultTag = challengerColor === "w" ? "0-1" : "1-0";
    } else if (matchResult.outcome === "draw") {
      resultTag = "1/2-1/2";
    }

    const pgnContent = buildAnnotatedPgn({
      pgn: chess.pgn(),
      openingName: challengerSummary?.openingName ?? "Défi P-Chess",
      playerColor: challengerColor,
      result: resultTag,
      playerName: challengerName.trim() || "Challenger",
      opponentName: bot.botName,
      moveMetrics: challengerTelemetry,
    });

    const blob = new Blob([pgnContent], {
      type: "application/x-chess-pgn;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p-chess-defi-${bot.slug}-${Date.now()}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [
    bot,
    challengerColor,
    challengerName,
    challengerSummary?.openingName,
    challengerTelemetry,
    chess,
    matchResult.outcome,
  ]);

  const submitChallengeToLeaderboard = useCallback(
    async (
      finalOutcome: "win" | "loss" | "draw",
      finalPgn: string,
      finalTelemetry: MoveTelemetry[],
      finalMovesSan: string[]
    ) => {
      if (!bot || finalMovesSan.length < 4 || submittedMatchId || submittingMatch) {
        return;
      }
      setSubmittingMatch(true);

      const summary = computeGameSummaryStats(
        finalTelemetry,
        challengerColor,
        finalMovesSan
      );
      const stylePayload = {
        aggression: summary.aggressionScore,
        solidity: summary.solidityScore,
        precision: summary.accuracyPercent,
        complexity: summary.complexityScore,
        speed: summary.speedScore,
      };

      try {
        const res = await fetch(`/api/bots/${encodeURIComponent(bot.slug)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            challengerName: challengerName.trim() || "Challenger",
            challengerColor,
            result: finalOutcome,
            pgn: finalPgn,
            challengerStyle: stylePayload,
          }),
        });
        const data = await res.json();
        if (res.ok && data.challenge?.id) {
          setSubmittedMatchId(data.challenge.id);
          await fetchPublicBot();
        }
      } catch (err) {
        console.error("Failed to record challenge:", err);
      } finally {
        setSubmittingMatch(false);
      }
    },
    [
      bot,
      challengerColor,
      challengerName,
      fetchPublicBot,
      submittedMatchId,
      submittingMatch,
    ]
  );

  const checkChallengeEnd = useCallback(
    (
      activeBot: PublicBotData,
      nextTelemetry: MoveTelemetry[],
      nextMovesSan: string[]
    ) => {
      if (!chess.isGameOver()) return false;

      let outcome: "win" | "loss" | "draw" = "draw";
      let reason = tx("Draw!", "Match nul !");
      const displayBotName = localizeBotName(activeBot.botName, locale);

      if (chess.isCheckmate()) {
        const winnerColor = chess.turn() === "w" ? "b" : "w";
        if (winnerColor === challengerColor) {
          outcome = "win";
          reason = tx(
            `Victory! You checkmated ${displayBotName}.`,
            `Victoire ! Tu as fait échec et mat contre ${displayBotName}.`
          );
          setSpeechBubble(
            locale === "fr"
              ? activeBot.personaConfig.quotes.defeat[0] ??
                  "Bravo, tu as trouvé la faille dans mon style !"
              : "Well played! You found the crack in my style."
          );
        } else {
          outcome = "loss";
          reason = tx(
            `Checkmate! ${displayBotName} wins the duel.`,
            `Échec et mat ! ${displayBotName} remporte le duel.`
          );
          setSpeechBubble(
            locale === "fr"
              ? activeBot.personaConfig.quotes.victory[0] ??
                  "Et mat ! Mon style a encore frappé."
              : "Checkmate! My style strikes again."
          );
        }
      }

      setMatchResult({ over: true, outcome, reason });
      submitChallengeToLeaderboard(
        outcome,
        chess.pgn(),
        nextTelemetry,
        nextMovesSan
      );
      return true;
    },
    [challengerColor, chess, locale, submitChallengeToLeaderboard, tx]
  );

  const triggerCloneMove = useCallback(
    (
      activeBot: PublicBotData,
      currentTelemetry: MoveTelemetry[],
      currentMovesSan: string[]
    ) => {
      if (chess.isGameOver() || chess.turn() === challengerColor) return;
      setCloneThinking(true);

      const ply = currentMovesSan.length + 1;
      const delayMs = computeBotDelayMs(
        activeBot.styleVector.speed ?? 60,
        ply,
        botClockMs
      );

      cloneTimeoutRef.current = setTimeout(async () => {
        const fenBefore = chess.fen();
        const currentBotColor = chess.turn() as PlayerColor;
        const decision = await selectCloneMoveAsync(
          fenBefore,
          activeBot.styleVector,
          activeBot.openingBook,
          activeBot.personaConfig,
          ply,
          activeBot.estimatedElo
        );

        if (decision) {
          const m = chess.move(decision.san);
          if (m) {
            const nextSan = [...currentMovesSan, m.san];
            if (isClockEnabled && activeTimeControl.incrementMs > 0) {
              if (currentBotColor === "w") {
                setWhiteClockMs(
                  (prev) => prev + activeTimeControl.incrementMs
                );
              } else {
                setBlackClockMs(
                  (prev) => prev + activeTimeControl.incrementMs
                );
              }
            }
            const botRecord = await analyzeSingleMoveAsync(
              fenBefore,
              m.san,
              delayMs,
              ply,
              1
            );
            const updatedTelemetry = botRecord
              ? [...currentTelemetry, botRecord]
              : currentTelemetry;
            setChallengerTelemetry(updatedTelemetry);
            setFen(chess.fen());
            setLastMove({ from: m.from, to: m.to });
            setMovesSan(nextSan);
            setEvalWhiteCp(
              botRecord ? botRecord.evalAfterCp : evaluateBoardWhiteCp(chess)
            );
            setCloneDecision(decision);
            setSpeechBubble(
              localizeCloneDecisionCommentary(
                decision,
                activeBot.ownerDisplayName,
                activeBot.styleVector,
                locale
              )
            );
            turnTimestampRef.current = Date.now();
            checkChallengeEnd(activeBot, updatedTelemetry, nextSan);
          }
        }
        setCloneThinking(false);
      }, delayMs);
    },
    [
      activeTimeControl.incrementMs,
      botClockMs,
      challengerColor,
      checkChallengeEnd,
      chess,
      isClockEnabled,
      locale,
    ]
  );

  const startNewChallenge = (
    nextColor: PlayerColor,
    nextTimeControl: TimeControlId = timeControlId
  ) => {
    if (cloneTimeoutRef.current) clearTimeout(cloneTimeoutRef.current);
    const preset = getTimeControlPreset(nextTimeControl);
    chess.reset();
    setFen(chess.fen());
    setChallengerColor(nextColor);
    setTimeControlId(nextTimeControl);
    setWhiteClockMs(preset.initialMs);
    setBlackClockMs(preset.initialMs);
    setSelectedSq(null);
    setLegalSq([]);
    setLastMove(null);
    setEvalWhiteCp(15);
    setCloneThinking(false);
    setCloneDecision(null);
    setChallengerTelemetry([]);
    setMovesSan([]);
    setMatchResult({ over: false, outcome: null, reason: "" });
    setSubmittedMatchId(null);
    turnTimestampRef.current = Date.now();

    if (bot) {
      const displayBotName = localizeBotName(bot.botName, locale);
      setSpeechBubble(
        locale === "fr"
          ? bot.personaConfig.quotes.greeting[0] ??
              `En garde ! Voyons si tu peux battre ${displayBotName}.`
          : `En garde! Let's see if you can beat ${displayBotName}.`
      );
      if (nextColor === "b") {
        cloneTimeoutRef.current = setTimeout(async () => {
          const fenBefore = chess.fen();
          const decision = await selectCloneMoveAsync(
            fenBefore,
            bot.styleVector,
            bot.openingBook,
            bot.personaConfig,
            1,
            bot.estimatedElo
          );
          if (decision) {
            const m = chess.move(decision.san);
            if (m) {
              const botRecord = await analyzeSingleMoveAsync(
                fenBefore,
                m.san,
                180,
                1,
                1
              );
              if (botRecord) {
                setChallengerTelemetry([botRecord]);
              }
              setFen(chess.fen());
              setLastMove({ from: m.from, to: m.to });
              setMovesSan([m.san]);
              setEvalWhiteCp(
                botRecord ? botRecord.evalAfterCp : evaluateBoardWhiteCp(chess)
              );
              setCloneDecision(decision);
              setSpeechBubble(
                localizeCloneDecisionCommentary(
                  decision,
                  bot.ownerDisplayName,
                  bot.styleVector,
                  locale
                )
              );
              turnTimestampRef.current = Date.now();
            }
          }
        }, 180);
      }
    }
  };

  // Live 100ms Chess Clock Countdown & Flag Detection for Challenge Arena
  useEffect(() => {
    if (
      !bot ||
      !isClockEnabled ||
      matchResult.over ||
      movesSan.length === 0
    ) {
      return;
    }

    const interval = setInterval(() => {
      const turn = chess.turn() as PlayerColor;
      if (turn === "w") {
        setWhiteClockMs((prev) => {
          if (prev <= 100) {
            clearInterval(interval);
            if (cloneTimeoutRef.current) clearTimeout(cloneTimeoutRef.current);
            setCloneThinking(false);
            const challengerLost = challengerColor === "w";
            const outcome: "win" | "loss" = challengerLost ? "loss" : "win";
            const displayBotName = localizeBotName(bot.botName, locale);
            const reason = challengerLost
              ? tx(
                  `Time expired! ${displayBotName} wins on the clock.`,
                  `Temps écoulé au cadran ! ${displayBotName} remporte le duel au temps.`
                )
              : tx(
                  `${displayBotName} flagged! You win on time.`,
                  `Temps écoulé pour ${displayBotName} ! Tu remportes le duel au temps.`
                );
            setMatchResult({ over: true, outcome, reason });
            submitChallengeToLeaderboard(
              outcome,
              chess.pgn(),
              telemetryRef.current,
              movesSanRef.current
            );
            return 0;
          }
          return prev - 100;
        });
      } else {
        setBlackClockMs((prev) => {
          if (prev <= 100) {
            clearInterval(interval);
            if (cloneTimeoutRef.current) clearTimeout(cloneTimeoutRef.current);
            setCloneThinking(false);
            const challengerLost = challengerColor === "b";
            const outcome: "win" | "loss" = challengerLost ? "loss" : "win";
            const displayBotName = localizeBotName(bot.botName, locale);
            const reason = challengerLost
              ? tx(
                  `Time expired! ${displayBotName} wins on the clock.`,
                  `Temps écoulé au cadran ! ${displayBotName} remporte le duel au temps.`
                )
              : tx(
                  `${displayBotName} flagged! You win on time.`,
                  `Temps écoulé pour ${displayBotName} ! Tu remportes le duel au temps.`
                );
            setMatchResult({ over: true, outcome, reason });
            submitChallengeToLeaderboard(
              outcome,
              chess.pgn(),
              telemetryRef.current,
              movesSanRef.current
            );
            return 0;
          }
          return prev - 100;
        });
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    bot,
    challengerColor,
    chess,
    isClockEnabled,
    locale,
    matchResult.over,
    movesSan.length,
    submitChallengeToLeaderboard,
    tx,
  ]);

  const executeChallengerMove = (
    from: Square,
    to: Square,
    piece?: string
  ): boolean => {
    if (
      !bot ||
      matchResult.over ||
      cloneThinking ||
      chess.turn() !== challengerColor
    ) {
      return false;
    }

    const fenBefore = chess.fen();
    const timeSpentMs = Math.max(150, Date.now() - turnTimestampRef.current);

    const promoChar = piece?.[1]?.toLowerCase();
    const promotion: "q" | "r" | "n" | "b" =
      promoChar === "r" || promoChar === "n" || promoChar === "b"
        ? promoChar
        : "q";

    let moveObj: ReturnType<typeof chess.move> | null = null;
    try {
      moveObj = chess.move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!moveObj) return false;

    const playedSan = moveObj.san;
    const ply = movesSan.length + 1;
    const nextMovesSan = [...movesSan, playedSan];

    if (isClockEnabled && activeTimeControl.incrementMs > 0) {
      if (challengerColor === "w") {
        setWhiteClockMs((prev) => prev + activeTimeControl.incrementMs);
      } else {
        setBlackClockMs((prev) => prev + activeTimeControl.incrementMs);
      }
    }

    setFen(chess.fen());
    setSelectedSq(null);
    setLegalSq([]);
    setLastMove({ from: moveObj.from, to: moveObj.to });
    setMovesSan(nextMovesSan);

    setTimeout(async () => {
      const moveRecord = await analyzeSingleMoveAsync(
        fenBefore,
        playedSan,
        timeSpentMs,
        ply,
        1
      );
      const nextTelemetry = moveRecord
        ? [...challengerTelemetry, moveRecord]
        : challengerTelemetry;
      setChallengerTelemetry(nextTelemetry);
      setEvalWhiteCp(
        moveRecord ? moveRecord.evalAfterCp : evaluateBoardWhiteCp(chess)
      );

      const ended = checkChallengeEnd(bot, nextTelemetry, nextMovesSan);
      if (!ended) {
        triggerCloneMove(bot, nextTelemetry, nextMovesSan);
      }
    }, 16);

    return true;
  };

  const handleSquareClick = (sq: Square) => {
    if (
      !bot ||
      matchResult.over ||
      cloneThinking ||
      chess.turn() !== challengerColor
    ) {
      return;
    }

    if (selectedSq && legalSq.includes(sq)) {
      executeChallengerMove(selectedSq, sq);
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === challengerColor) {
      setSelectedSq(sq);
      const moves = chess.moves({ square: sq, verbose: true });
      setLegalSq(moves.map((m) => m.to as Square));
    } else {
      setSelectedSq(null);
      setLegalSq([]);
    }
  };

  const handleConcludeAndJudge = async () => {
    if (!bot || matchResult.over || movesSan.length < 4) return;

    const challengerPerspectiveCp =
      challengerColor === "w" ? evalWhiteCp : -evalWhiteCp;
    const displayBotName = localizeBotName(bot.botName, locale);
    let outcome: "win" | "loss" | "draw" = "draw";
    let reason = tx(
      "Match adjudicated by evaluation: balanced draw!",
      "Partie conclue et jugée à l'évaluation : Match nul équilibré !"
    );

    if (challengerPerspectiveCp >= 120) {
      outcome = "win";
      reason = tx(
        `Victory on evaluation (+${(challengerPerspectiveCp / 100).toFixed(
          1
        )}) against ${displayBotName}!`,
        `Victoire aux points (+${(challengerPerspectiveCp / 100).toFixed(
          1
        )}) contre ${displayBotName} !`
      );
    } else if (challengerPerspectiveCp <= -120) {
      outcome = "loss";
      reason = tx(
        `${displayBotName} wins on evaluation (${(
          challengerPerspectiveCp / 100
        ).toFixed(1)}).`,
        `${displayBotName} l'emporte à l'évaluation (${(
          challengerPerspectiveCp / 100
        ).toFixed(1)}).`
      );
    }

    setMatchResult({ over: true, outcome, reason });
    await submitChallengeToLeaderboard(
      outcome,
      chess.pgn(),
      challengerTelemetry,
      movesSan
    );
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

  const handleCopyChallengeUrl = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="h-96 animate-pulse rounded-xl bg-arena-900 border border-slate-800" />
      </div>
    );
  }

  if (notFoundError || !bot) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-white">
          {notFoundError || tx("AI Clone not found", "Clone IA introuvable")}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          {tx(
            "Check the challenge link shared by your friend or build your own AI Clone on P-Chess.",
            "Vérifie le lien partagé par ton ami ou crée ton propre Clone IA sur P-Chess."
          )}
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-md bg-emerald-500 px-5 py-2.5 text-xs font-bold text-slate-950"
        >
          {tx("Create my own AI Clone", "Créer mon propre Clone IA")}
        </Link>
      </div>
    );
  }

  const displayBotName = localizeBotName(bot.botName, locale);
  const displayArchetype = localizeArchetype(
    bot.personaConfig.archetypeTitle,
    locale
  );
  const displaySubtitle = localizeArchetypeSubtitle(
    bot.personaConfig.archetypeSubtitle,
    locale
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Top Challenge Hero Banner */}
      <div className="rounded-xl border border-slate-800 bg-arena-900 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-slate-700 bg-arena-950 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-300">
                {displayArchetype}
              </span>
              <span className="rounded border border-slate-700 bg-arena-950 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-300">
                {bot.styleVector.behavioralDna?.measuredElo
                  ? `${bot.estimatedElo} ELO`
                  : `~${bot.estimatedElo} ELO`}
              </span>
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-white">
              {tx(
                `Official Challenge: Play ${displayBotName}`,
                `Défi Officiel : Affronte le ${displayBotName}`
              )}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              {displaySubtitle} •{" "}
              {tx(
                `Calibrated from ${bot.gamesAnalyzed} real game(s) by ${bot.ownerDisplayName}`,
                `Calibré sur ${bot.gamesAnalyzed} partie(s) réelles de ${bot.ownerDisplayName}`
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyChallengeUrl}
            className="rounded-md border border-slate-700 bg-arena-950 px-4 py-2.5 text-xs font-bold text-emerald-300 hover:bg-slate-800"
          >
            {copiedUrl
              ? tx("Link copied!", "Lien copié !")
              : tx("Share Challenge", "Partager ce Défi")}
          </button>
        </div>
      </div>

      {/* Main Grid: Left = Radar + Comparator + Leaderboard | Right = Challenge Chessboard */}
      <div className="grid gap-8 lg:grid-cols-12">
        <PublicChallengeSidebar
          bot={bot}
          challengerName={challengerName}
          challengerLiveStyle={challengerLiveStyle}
          challengerSummary={challengerSummary}
          onExportAnnotatedPgn={handleExportChallengePgn}
        />

        {/* Right Column: Live Challenge Chessboard & Persona Bubble */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-arena-900 p-6">
            {/* Challenger Setup Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <span className="text-xs font-semibold text-slate-400">
                  {tx("Player:", "Joueur :")}
                </span>
                <input
                  type="text"
                  maxLength={28}
                  value={challengerName}
                  onChange={(e) => setCustomChallengerName(e.target.value)}
                  placeholder={tx(
                    "Your leaderboard nickname...",
                    "Ton pseudo pour le classement..."
                  )}
                  className="w-full rounded-md border border-slate-700 bg-arena-950 px-3 py-1.5 text-xs font-bold text-white focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={timeControlId}
                  onChange={(e) => {
                    const nextTc = e.target.value as TimeControlId;
                    startNewChallenge(challengerColor, nextTc);
                  }}
                  className="rounded-md border border-slate-700 bg-arena-950 px-2.5 py-1.5 font-mono text-xs font-semibold text-emerald-300 focus:border-emerald-600 focus:outline-none"
                  title={tx("Chess clock time control", "Cadence de la pendule")}
                >
                  {TIME_CONTROL_PRESETS.map((tc) => (
                    <option key={tc.id} value={tc.id}>
                      {localizeTimeControlLabel(tc.label, locale)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => startNewChallenge("w", timeControlId)}
                  className={`rounded px-3 py-1.5 text-xs font-semibold ${
                    challengerColor === "w"
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-arena-950 text-slate-400 border border-slate-800"
                  }`}
                >
                  {tx("White", "Blancs")}
                </button>
                <button
                  type="button"
                  onClick={() => startNewChallenge("b", timeControlId)}
                  className={`rounded px-3 py-1.5 text-xs font-semibold ${
                    challengerColor === "b"
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-arena-950 text-slate-400 border border-slate-800"
                  }`}
                >
                  {tx("Black", "Noirs")}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    startNewChallenge(challengerColor, timeControlId)
                  }
                  className="rounded border border-slate-700 bg-arena-950 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                >
                  {tx("New Game", "Nouvelle partie")}
                </button>
              </div>
            </div>

            {/* Clone Live Commentary Speech Bubble + Bot Clock */}
            <div className="mt-4 rounded-lg border border-slate-800 bg-arena-950 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-300">
                  {displayBotName}{" "}
                  {cloneThinking && (
                    <span className="ml-1 text-[10px] text-amber-300">
                      {tx(
                        `(thinking like ${bot.ownerDisplayName}...)`,
                        `(réfléchit comme ${bot.ownerDisplayName}...)`
                      )}
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  {cloneDecision && (
                    <span className="rounded border border-slate-700 bg-arena-900 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                      {cloneDecision.source === "opening_book"
                        ? tx(
                            `${bot.ownerDisplayName}'s Repertoire (${cloneDecision.bookFrequencyPct}%)`,
                            `Répertoire de ${bot.ownerDisplayName} (${cloneDecision.bookFrequencyPct}%)`
                          )
                        : cloneDecision.source === "opening_setup"
                        ? tx(
                            `${bot.ownerDisplayName}'s Setup DNA (${cloneDecision.setupFrequencyPct}%)`,
                            `Schéma de ${bot.ownerDisplayName} (${cloneDecision.setupFrequencyPct}%)`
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
                  {isClockEnabled && (
                    <span
                      className={`rounded border px-2.5 py-1 font-mono text-xs font-bold tracking-wider ${
                        !matchResult.over && activeTurnColor === botColor
                          ? botClockMs < 20_000
                            ? "border-slate-700 bg-rose-500/15 text-rose-300"
                            : "border-slate-600 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-800 bg-arena-900 text-slate-400"
                      }`}
                    >
                      {formatClockMs(botClockMs)}
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-1.5 text-xs sm:text-sm italic text-slate-200">
                &ldquo;{speechBubble}&rdquo;
              </p>
            </div>

            {/* Match Result Banner if finished */}
            {matchResult.over && (
              <div className="mt-4 rounded-lg border border-slate-700 bg-arena-950 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-white">
                      {matchResult.reason}
                    </h4>
                    <p className="text-xs text-emerald-300 mt-0.5">
                      {submittedMatchId
                        ? tx(
                            "Challenge recorded on the Leaderboard and Radar Comparator updated.",
                            "Défi homologué sur le Tableau des Scores et Radar comparatif mis à jour."
                          )
                        : submittingMatch
                        ? tx("Saving score...", "Enregistrement du score...")
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {challengerTelemetry.length > 0 && (
                      <button
                        type="button"
                        onClick={handleExportChallengePgn}
                        className="rounded-md border border-slate-700 bg-emerald-500/10 px-3.5 py-2 font-mono text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        {tx("Export Annotated PGN", "Exporter PGN Annoté")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startNewChallenge(challengerColor)}
                      className="rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      {tx("Instant Rematch", "Revanche immédiate")}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Interactive Challenge Board */}
            <div className="mt-5 max-w-[490px] mx-auto overflow-hidden rounded-xl border border-slate-800">
              <Chessboard
                id="PublicChallengeBoard"
                position={fen}
                boardOrientation={challengerColor === "w" ? "white" : "black"}
                onPieceDrop={(s, t, piece) =>
                  executeChallengerMove(s as Square, t as Square, piece)
                }
                onSquareClick={(sq) => handleSquareClick(sq as Square)}
                customSquareStyles={customSquareStyles}
                customDarkSquareStyle={{ backgroundColor: "#1e293b" }}
                customLightSquareStyle={{ backgroundColor: "#cbd5e1" }}
                animationDuration={75}
              />
            </div>

            {/* Bottom Action Bar + Challenger Clock */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
              <div className="flex items-center gap-3">
                {isClockEnabled && (
                  <div
                    className={`rounded-md border px-3 py-1 font-mono text-sm font-bold tracking-wider ${
                      !matchResult.over && activeTurnColor === challengerColor
                        ? challengerClockMs < 20_000
                          ? "border-slate-700 bg-rose-500/20 text-rose-300"
                          : "border-slate-600 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-arena-950 text-slate-400"
                    }`}
                  >
                    {formatClockMs(challengerClockMs)}
                  </div>
                )}
                <div className="font-mono text-xs text-slate-400">
                  {tx("Moves played:", "Coups joués :")}{" "}
                  <strong className="text-white">
                    {Math.ceil(movesSan.length / 2)}
                  </strong>
                </div>
              </div>

              {!matchResult.over && movesSan.length >= 4 && (
                <button
                  type="button"
                  onClick={handleConcludeAndJudge}
                  disabled={submittingMatch}
                  className="rounded-md bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  {tx(
                    "Record Duel & Compare Styles",
                    "Homologuer le duel & Comparer nos styles"
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
