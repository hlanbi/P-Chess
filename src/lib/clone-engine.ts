import { Chess } from "chess.js";
import {
  analyzeMultiPV,
  buildPieceDestKey,
  isMoveFianchetto,
  type CandidateMoveAnalysis,
} from "./chess-engine";
import { detectOpening, normalizeFen } from "./openings";
import type {
  BehavioralDna,
  GameSummaryStats,
  MoveTelemetry,
  OpeningMoveStat,
  OpeningSummaryItem,
  OpeningTrie,
  PersonaConfig,
  PlayerColor,
  StyleVector,
} from "../types/chess";

export interface GameInputForClone {
  pgn: string;
  playerColor: PlayerColor;
  result: string;
  openingName?: string | null;
  moveMetrics: MoveTelemetry[];
  summaryStats: GameSummaryStats;
}

export interface CloneBuildOutput {
  archetype: string;
  estimatedElo: number;
  gamesAnalyzed: number;
  confidence: number;
  styleVector: StyleVector;
  openingBook: OpeningTrie;
  personaConfig: PersonaConfig;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function toTopMoveStats(
  counts: Map<string, number>,
  total: number,
  limit: number = 4
): OpeningMoveStat[] {
  if (total <= 0) return [];
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([san, count]) => ({
      san,
      count,
      pct: Math.round((count / total) * 100),
    }));
}

interface ParsedGameForBacktest {
  color: PlayerColor;
  openingSteps: Array<{ normFen: string; san: string; pieceDestKey: string }>;
}

/**
 * Honest Leave-One-Out Cross-Validation (LOO-CV) of the player's opening repertoire.
 * For each game g, temporarily removes g's counts from OpeningTrie and OpeningSetupDNA,
 * then measures how often the remaining games predict g's real opening moves (plies 1..16).
 */
function computeLeaveOneOutOpeningFidelity(
  parsedGames: ParsedGameForBacktest[],
  openingBook: OpeningTrie,
  setupRawCounts: { w: Record<string, number>; b: Record<string, number> },
  colorTotals: { w: number; b: number }
): number {
  if (parsedGames.length < 2) return 35;

  let totalChecks = 0;
  let totalHits = 0;

  // Cap at 40 games for fast O(N) backtest (<10ms)
  const sample = parsedGames.slice(0, 40);

  for (const game of sample) {
    const otherColorGames = colorTotals[game.color] - 1;
    if (otherColorGames <= 0) continue;

    // Count how many times each (fen, san) and pieceDestKey occurred in THIS game
    const gameFenCounts = new Map<string, number>();
    const gameSetupKeys = new Set<string>();
    for (const step of game.openingSteps) {
      const k = `${step.normFen}||${step.san}`;
      gameFenCounts.set(k, (gameFenCounts.get(k) ?? 0) + 1);
      gameSetupKeys.add(step.pieceDestKey);
    }

    for (const step of game.openingSteps) {
      totalChecks++;

      // 1. Check Leave-One-Out exact OpeningTrie prediction (top-2 weighted moves)
      const bookNode = openingBook[step.normFen];
      if (bookNode) {
        const otherEntries: Array<[string, number]> = [];
        for (const [san, cnt] of Object.entries(bookNode)) {
          const selfCnt = gameFenCounts.get(`${step.normFen}||${san}`) ?? 0;
          const rem = cnt - selfCnt;
          if (rem > 0) otherEntries.push([san, rem]);
        }

        if (otherEntries.length > 0) {
          otherEntries.sort((a, b) => b[1] - a[1]);
          const top1 = otherEntries[0][0];
          const top2 = otherEntries[1]?.[0];
          if (step.san === top1) {
            totalHits += 1.0;
            continue;
          }
          if (step.san === top2) {
            totalHits += 0.65;
            continue;
          }
        }
      }

      // 2. Fallback: Check Leave-One-Out OpeningSetupDNA match
      const rawCnt = setupRawCounts[game.color][step.pieceDestKey] ?? 0;
      const otherSetupCnt = rawCnt - (gameSetupKeys.has(step.pieceDestKey) ? 1 : 0);
      const otherSetupFreq = otherSetupCnt / otherColorGames;
      if (otherSetupFreq >= 0.4) {
        totalHits += 0.7;
      } else if (otherSetupFreq >= 0.22) {
        totalHits += 0.35;
      }
    }
  }

  if (totalChecks === 0) return 35;
  return clamp((totalHits / totalChecks) * 100, 15, 96);
}

/**
 * Aggregates a player's recorded games to construct their complete Clone Engine v2 Profile:
 * - OpeningTrie (exact move frequencies in the first 20 plies)
 * - OpeningSetupDNA (per-color piece-square opening heatmap for move-order resilience)
 * - BehavioralDna (castling side, queen trades, fianchettos, wing pawn pushes, LOO fidelity)
 * - 5-axis StyleVector + ACPL & blunder rates
 * - Archetype & PersonaEngine configuration
 */
export function buildBotProfileFromGames(
  games: GameInputForClone[],
  displayName: string
): CloneBuildOutput {
  const gamesAnalyzed = games.length;

  const openingBook: OpeningTrie = {};
  const openingMap = new Map<
    string,
    {
      name: string;
      color: PlayerColor;
      count: number;
      wins: number;
      firstMoves: string;
    }
  >();

  // Clone Engine v2 Behavioral DNA accumulators
  const colorTotals = { w: 0, b: 0 };
  const setupRawCounts: { w: Record<string, number>; b: Record<string, number> } = {
    w: {},
    b: {},
  };
  const whiteFirstMap = new Map<string, number>();
  const blackVsE4Map = new Map<string, number>();
  const blackVsD4Map = new Map<string, number>();
  let blackVsE4Total = 0;
  let blackVsD4Total = 0;

  let kingsideCastles = 0;
  let queensideCastles = 0;
  let fianchettoGames = 0;
  let earlyQueenTradeGames = 0;
  let wingPawnPushGames = 0;

  const parsedForBacktest: ParsedGameForBacktest[] = [];

  let sumAggression = 0;
  let sumSolidity = 0;
  let sumComplexity = 0;
  let sumSpeed = 0;
  let totalPlayerMoves = 0;
  let totalCpLoss = 0;
  let totalBlunders = 0;
  let totalInaccuracies = 0;

  // Fallback accuracy from summaryStats when games were fast-imported (moveMetrics = [])
  let sumFallbackAcpl = 0;
  let fallbackAcplCount = 0;
  const observedElos: number[] = [];

  const phaseLoss = {
    opening: { loss: 0, count: 0 },
    middlegame: { loss: 0, count: 0 },
    endgame: { loss: 0, count: 0 },
  };

  for (const game of games) {
    const pColor: PlayerColor = game.playerColor === "b" ? "b" : "w";
    sumAggression += game.summaryStats?.aggressionScore ?? 50;
    sumSolidity += game.summaryStats?.solidityScore ?? 50;
    sumComplexity += game.summaryStats?.complexityScore ?? 50;
    sumSpeed += game.summaryStats?.speedScore ?? 50;

    if (typeof game.summaryStats?.acpl === "number" && game.summaryStats.acpl > 0) {
      sumFallbackAcpl += game.summaryStats.acpl;
      fallbackAcplCount++;
    }

    // Extract real ELO from summaryStats or PGN headers ([WhiteElo]/[BlackElo])
    let gameElo = game.summaryStats?.playerElo;
    if (!gameElo && game.pgn) {
      const eloTag = pColor === "w" ? "WhiteElo" : "BlackElo";
      const match = game.pgn.match(new RegExp(`\\[${eloTag}\\s+"(\\d+)"\\]`, "i"));
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (!Number.isNaN(parsed) && parsed >= 400 && parsed <= 3400) {
          gameElo = parsed;
        }
      }
    }
    if (gameElo && gameElo >= 400 && gameElo <= 3400) {
      observedElos.push(gameElo);
    }

    // Replay game to populate OpeningTrie (20 plies) + OpeningSetupDNA + BehavioralDNA
    const chess = new Chess();
    try {
      chess.loadPgn(game.pgn);
    } catch {
      continue;
    }

    const historyVerbose = chess.history({ verbose: true });
    if (historyVerbose.length < 4) continue;

    colorTotals[pColor] += 1;

    const movesSan = historyVerbose.map((m) => m.san);
    const detected = detectOpening(movesSan);
    const openingName = game.openingName || detected.name;

    const firstMovesPreview = movesSan
      .slice(0, 6)
      .map((m, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.${m}` : m))
      .join(" ");

    const mapKey = `${pColor}:${openingName}`;
    const existingOp = openingMap.get(mapKey) ?? {
      name: openingName,
      color: pColor,
      count: 0,
      wins: 0,
      firstMoves: firstMovesPreview,
    };
    existingOp.count += 1;
    if (
      (pColor === "w" && game.result === "1-0") ||
      (pColor === "b" && game.result === "0-1")
    ) {
      existingOp.wins += 1;
    }
    openingMap.set(mapKey, existingOp);

    // Track first-move signatures
    if (pColor === "w" && movesSan[0]) {
      whiteFirstMap.set(movesSan[0], (whiteFirstMap.get(movesSan[0]) ?? 0) + 1);
    } else if (pColor === "b" && movesSan[0] && movesSan[1]) {
      if (movesSan[0] === "e4") {
        blackVsE4Total++;
        blackVsE4Map.set(movesSan[1], (blackVsE4Map.get(movesSan[1]) ?? 0) + 1);
      } else if (movesSan[0] === "d4") {
        blackVsD4Total++;
        blackVsD4Map.set(movesSan[1], (blackVsD4Map.get(movesSan[1]) ?? 0) + 1);
      }
    }

    // Replay for OpeningTrie (plies 1..24), SetupDNA (plies 1..20), and game-level habits
    const replay = new Chess();
    const maxBookPly = Math.min(historyVerbose.length, 24);
    const gameSetupKeys = new Set<string>();
    const openingSteps: Array<{
      normFen: string;
      san: string;
      pieceDestKey: string;
    }> = [];

    let gameCastledK = false;
    let gameCastledQ = false;
    let gameFianchetto = false;
    let gameEarlyQueenTrade = false;
    let gameWingPushCount = 0;

    for (let i = 0; i < historyVerbose.length; i++) {
      const move = historyVerbose[i];
      const turnColor = replay.turn() as PlayerColor;
      const moveSan = move.san;
      const ply = i + 1;

      if (turnColor === pColor) {
        const pieceDestKey = buildPieceDestKey(move);

        if (i < maxBookPly) {
          const normFen = normalizeFen(replay.fen());
          if (!openingBook[normFen]) {
            openingBook[normFen] = {};
          }
          openingBook[normFen][moveSan] =
            (openingBook[normFen][moveSan] ?? 0) + 1;

          gameSetupKeys.add(pieceDestKey);
          if (ply <= 16) {
            openingSteps.push({ normFen, san: moveSan, pieceDestKey });
          }
        }

        if (moveSan === "O-O") gameCastledK = true;
        if (moveSan === "O-O-O") gameCastledQ = true;
        if (ply <= 20 && isMoveFianchetto(move, pColor)) {
          gameFianchetto = true;
        }
        if (
          ply <= 30 &&
          move.piece === "p" &&
          (move.to[0] === "a" ||
            move.to[0] === "b" ||
            move.to[0] === "g" ||
            move.to[0] === "h")
        ) {
          gameWingPushCount++;
        }
      }

      if (ply <= 30 && move.piece === "q" && move.captured === "q") {
        gameEarlyQueenTrade = true;
      }

      replay.move(moveSan);
    }

    for (const key of Array.from(gameSetupKeys)) {
      setupRawCounts[pColor][key] = (setupRawCounts[pColor][key] ?? 0) + 1;
    }
    if (gameCastledK) kingsideCastles++;
    if (gameCastledQ) queensideCastles++;
    if (gameFianchetto) fianchettoGames++;
    if (gameEarlyQueenTrade) earlyQueenTradeGames++;
    if (gameWingPushCount >= 2) wingPawnPushGames++;

    parsedForBacktest.push({ color: pColor, openingSteps });

    // Aggregate deep move-level telemetry (present on deeply analyzed games)
    const playerTelemetry = (game.moveMetrics ?? []).filter(
      (m) => m.color === pColor
    );
    for (const m of playerTelemetry) {
      totalPlayerMoves += 1;
      totalCpLoss += m.cpLoss;
      if (m.classification === "blunder") totalBlunders += 1;
      if (
        m.classification === "inaccuracy" ||
        m.classification === "mistake"
      ) {
        totalInaccuracies += 1;
      }

      if (m.ply <= 14) {
        phaseLoss.opening.loss += m.cpLoss;
        phaseLoss.opening.count += 1;
      } else if (m.ply <= 40) {
        phaseLoss.middlegame.loss += m.cpLoss;
        phaseLoss.middlegame.count += 1;
      } else {
        phaseLoss.endgame.loss += m.cpLoss;
        phaseLoss.endgame.count += 1;
      }
    }
  }

  // Normalize OpeningSetupDNA frequencies per color (keep moves played in >= 12% of games, max 24 keys/color)
  const buildNormalizedSetup = (color: PlayerColor): Record<string, number> => {
    const denom = colorTotals[color];
    if (denom <= 0) return {};
    const entries = Object.entries(setupRawCounts[color])
      .map(([k, cnt]) => [k, Number((cnt / denom).toFixed(3))] as const)
      .filter(([, freq]) => freq >= 0.12)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24);
    return Object.fromEntries(entries);
  };

  const totalValidGames = Math.max(1, colorTotals.w + colorTotals.b);
  const openingFidelityPct = computeLeaveOneOutOpeningFidelity(
    parsedForBacktest,
    openingBook,
    setupRawCounts,
    colorTotals
  );

  // Balance score rewards having substantial games with BOTH White and Black
  const minColorGames = Math.min(colorTotals.w, colorTotals.b);
  const volumeScore = Math.min(100, Math.round((totalValidGames / 30) * 100));
  const colorBalanceScore = Math.min(100, Math.round((minColorGames / 10) * 100));
  const styleFidelityPct = clamp(
    openingFidelityPct * 0.55 + volumeScore * 0.25 + colorBalanceScore * 0.2,
    20,
    98
  );

  // Compute real median ELO from Chess.com / Lichess headers when present
  let measuredElo: number | undefined;
  if (observedElos.length > 0) {
    const sortedElos = [...observedElos].sort((a, b) => a - b);
    const mid = Math.floor(sortedElos.length / 2);
    const median =
      sortedElos.length % 2 === 1
        ? sortedElos[mid]
        : (sortedElos[mid - 1] + sortedElos[mid]) / 2;
    measuredElo = clamp(median / 10, 50, 320) * 10;
  }

  const behavioralDna: BehavioralDna = {
    whiteGamesCount: colorTotals.w,
    blackGamesCount: colorTotals.b,
    openingSetup: {
      w: buildNormalizedSetup("w"),
      b: buildNormalizedSetup("b"),
    },
    whiteFirstMoves: toTopMoveStats(whiteFirstMap, colorTotals.w, 4),
    blackVsE4: toTopMoveStats(blackVsE4Map, blackVsE4Total, 4),
    blackVsD4: toTopMoveStats(blackVsD4Map, blackVsD4Total, 4),
    kingsideCastlePct: clamp((kingsideCastles / totalValidGames) * 100, 0, 100),
    queensideCastlePct: clamp((queensideCastles / totalValidGames) * 100, 0, 100),
    fianchettoPct: clamp((fianchettoGames / totalValidGames) * 100, 0, 100),
    queenTradePct: clamp((earlyQueenTradeGames / totalValidGames) * 100, 0, 100),
    wingPawnPushPct: clamp((wingPawnPushGames / totalValidGames) * 100, 0, 100),
    openingFidelityPct,
    styleFidelityPct,
    ...(measuredElo !== undefined ? { measuredElo } : {}),
  };

  const confidence = clamp(
    Math.min(60, totalValidGames * 3) + Math.round(openingFidelityPct * 0.4),
    18,
    98
  );

  const acpl =
    totalPlayerMoves > 0
      ? Math.round(totalCpLoss / totalPlayerMoves)
      : fallbackAcplCount > 0
        ? Math.round(sumFallbackAcpl / fallbackAcplCount)
        : 42;
  const precision = clamp(100 * Math.exp(-acpl / 135), 20, 96);
  const aggression =
    gamesAnalyzed > 0 ? clamp(sumAggression / gamesAnalyzed, 15, 96) : 55;
  const solidity =
    gamesAnalyzed > 0 ? clamp(sumSolidity / gamesAnalyzed, 15, 96) : 55;
  const complexity =
    gamesAnalyzed > 0 ? clamp(sumComplexity / gamesAnalyzed, 15, 96) : 55;
  const speed =
    gamesAnalyzed > 0 ? clamp(sumSpeed / gamesAnalyzed, 15, 96) : 60;

  const blunderRate =
    totalPlayerMoves > 0
      ? Number(
          Math.min(0.35, Math.max(0.02, totalBlunders / totalPlayerMoves)).toFixed(
            3
          )
        )
      : 0.06;
  const inaccuracyRate =
    totalPlayerMoves > 0
      ? Number(
          Math.min(
            0.45,
            Math.max(0.05, totalInaccuracies / totalPlayerMoves)
          ).toFixed(3)
        )
      : 0.13;

  // Determine strongest phase
  const phaseAcpls: Array<{
    phase: "opening" | "middlegame" | "endgame";
    avg: number;
  }> = [
    {
      phase: "opening",
      avg:
        phaseLoss.opening.count > 0
          ? phaseLoss.opening.loss / phaseLoss.opening.count
          : 40,
    },
    {
      phase: "middlegame",
      avg:
        phaseLoss.middlegame.count > 0
          ? phaseLoss.middlegame.loss / phaseLoss.middlegame.count
          : 45,
    },
    {
      phase: "endgame",
      avg:
        phaseLoss.endgame.count > 0
          ? phaseLoss.endgame.loss / phaseLoss.endgame.count
          : 50,
    },
  ];
  phaseAcpls.sort((a, b) => a.avg - b.avg);
  const bestPhase = phaseAcpls[0].phase;

  const styleVector: StyleVector = {
    aggression,
    solidity,
    precision,
    complexity,
    speed,
    acpl,
    blunderRate,
    inaccuracyRate,
    bestPhase,
    behavioralDna,
  };

  // Prefer real measured ELO from Chess.com/Lichess PGN headers when available;
  // otherwise estimate from precision, ACPL, and blunderRate.
  const rawElo =
    850 +
    precision * 13.5 -
    blunderRate * 950 +
    Math.min(120, gamesAnalyzed * 4);
  const estimatedElo = measuredElo ?? clamp(rawElo / 10, 80, 235) * 10;

  const favoriteOpenings: OpeningSummaryItem[] = Array.from(
    openingMap.values()
  )
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((op) => ({
      name: op.name,
      color: op.color,
      count: op.count,
      winRate: Math.round((op.wins / op.count) * 100),
      firstMoves: op.firstMoves,
    }));

  const personaConfig = buildPersonaConfig(
    displayName,
    styleVector,
    favoriteOpenings,
    estimatedElo
  );

  return {
    archetype: personaConfig.archetypeTitle,
    estimatedElo,
    gamesAnalyzed,
    confidence,
    styleVector,
    openingBook,
    personaConfig,
  };
}

function buildPersonaConfig(
  displayName: string,
  style: StyleVector,
  favoriteOpenings: OpeningSummaryItem[],
  estimatedElo: number
): PersonaConfig {
  const topOpeningName =
    favoriteOpenings[0]?.name ?? "mes variantes favorites";

  let archetypeId = "tactical_sniper";
  let archetypeTitle = "Le Sniper Tactique";
  let archetypeSubtitle = "Calcul froid, punition immédiate des imprécisions";
  let badgeColor = "emerald";

  if (style.aggression >= 68 && style.complexity >= 60) {
    archetypeId = "romantic_attacker";
    archetypeTitle = "L'Attaquant Romantique";
    archetypeSubtitle = "Sacrifices, colonne ouverte et assaut direct sur le Roi";
    badgeColor = "rose";
  } else if (style.solidity >= 66 && style.aggression < 62) {
    archetypeId = "granite_fortress";
    archetypeTitle = "La Forteresse de Granit";
    archetypeSubtitle = "Structure de fer, prophylaxie et zéro cadeau";
    badgeColor = "sky";
  } else if (style.speed >= 74 && style.aggression >= 58) {
    archetypeId = "blitz_instinct";
    archetypeTitle = "Le Blitzkrieg Instinctif";
    archetypeSubtitle = "Pression au temps, jeu d'intuition et pièges rapides";
    badgeColor = "amber";
  } else if (style.precision >= 72 && style.solidity >= 60) {
    archetypeId = "boa_constrictor";
    archetypeTitle = "Le Boa Positionnel";
    archetypeSubtitle = "Étouffement stratégique et maîtrise des finales";
    badgeColor = "teal";
  } else if (style.complexity >= 66) {
    archetypeId = "chaos_magician";
    archetypeTitle = "Le Magicien du Chaos";
    archetypeSubtitle = "Positions asymétriques et complications tactiques";
    badgeColor = "purple";
  }

  const traits: string[] = [];
  if (style.aggression >= 65) traits.push("Chasseur de Roi (Haute Agressivité)");
  else if (style.solidity >= 65) traits.push("Muraille Positionnelle");
  else traits.push("Équilibre Attaque / Défense");

  if (style.complexity >= 62) traits.push("Refuse les échanges simplificateurs");
  else traits.push("Aime simplifier vers des finales claires");

  if (style.speed >= 70) traits.push("Exécution ultra-rapide à l'instinct");
  else traits.push("Réflexion méthodique et calculée");

  const phaseLabels = {
    opening: "Redoutable dès la sortie d'ouverture",
    middlegame: "Pic de dangerosité en milieu de jeu",
    endgame: "Chirurgical dans les fins de partie",
  };
  traits.push(phaseLabels[style.bestPhase]);

  const bio = `Je suis le double IA de ${displayName} (~${estimatedElo} ELO). Calibré sur son ADN échiquéen réel : ${archetypeTitle.toLowerCase()}, spécialiste de ${topOpeningName}, avec un indice d'agressivité de ${style.aggression}/100 et une précision de ${style.precision}%.`;

  return {
    archetypeId,
    archetypeTitle,
    archetypeSubtitle,
    badgeColor,
    bio,
    traits,
    favoriteOpenings,
    quotes: {
      greeting: [
        `Salut ! Je suis le clone de ${displayName}. Prêt à affronter mon répertoire (${topOpeningName}) ?`,
        `Bienvenue dans le cerveau échiquéen de ${displayName}. Voyons si tu trouves la faille dans mon style !`,
      ],
      inBook: [
        `100% dans la mémoire d'ouverture de ${displayName}. Je joue ce coup les yeux fermés !`,
        `Tu entres exactement dans ma préparation favorite (${topOpeningName}).`,
        `Coup réflexe du répertoire de ${displayName} !`,
      ],
      aggressiveMove: [
        `On ne recule jamais ! Pression maximale sur ton camp, façon ${displayName}.`,
        `Indice d'agressivité à ${style.aggression}/100 : j'ouvre les lignes !`,
        `C'est le moment de créer du chaos tactique sur l'échiquier.`,
      ],
      solidMove: [
        `Consolidation tranquille. ${displayName} adore verrouiller le centre avant de frapper.`,
        `Sécurité du roi et structure propre : tu ne passeras pas facilement.`,
        `Un coup prophylactique typique de mon style (${style.solidity}/100 en solidité).`,
      ],
      capture: [
        `Je prends ! La tension monte d'un cran.`,
        `Échange calculé selon les habitudes de ${displayName}.`,
      ],
      check: [
        `Échec au Roi ! C'est ma signature offensive.`,
        `Attention à ton Roi, j'adore prendre l'initiative avec échec !`,
      ],
      blunderPlayed: [
        `Oups… j'ai joué un peu trop vite à l'instinct, exactement comme ${displayName} sous pression !`,
        `Hmm, ce coup est un peu douteux, c'est mon côté humain qui ressort !`,
      ],
      opponentBlunder: [
        `Merci pour ce cadeau tactique ! ${displayName} ne rate jamais cette opportunité.`,
        `Imprécision détectée ! Mon capteur tactique passe à l'attaque.`,
      ],
      victory: [
        `Et mat ! Le style de ${displayName} a encore frappé. Revanche ?`,
        `Victoire du Clone ! Tu viens de subir la spéciale de ${displayName}.`,
      ],
      defeat: [
        `Bien joué ! Tu as réussi à faire plier le clone de ${displayName}. Ton score est enregistré !`,
        `Bravo, tu as trouvé la faille dans mon style aujourd'hui !`,
      ],
    },
  };
}

export interface CloneMoveDecision {
  san: string;
  uci: string;
  source: "opening_book" | "opening_setup" | "style_engine" | "human_imprecision";
  engine?: "opening_book" | "stockfish19" | "ts_fallback";
  bookFrequencyPct?: number;
  setupFrequencyPct?: number;
  candidateInfo?: CandidateMoveAnalysis;
  commentary: string;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Tier 1: Power-law weighted OpeningTrie lookup (plies 1..24).
 * Runs in <1ms before any engine search so opening repertoire moves are instant and exact.
 */
export function tryOpeningTrieMove(
  fen: string,
  openingBook: OpeningTrie,
  persona: PersonaConfig,
  ply: number
): CloneMoveDecision | null {
  if (ply > 24) return null;

  const normFen = normalizeFen(fen);
  const bookMoves = openingBook[normFen];
  if (!bookMoves || Object.keys(bookMoves).length === 0) return null;

  const entries = Object.entries(bookMoves).sort((a, b) => b[1] - a[1]);
  const totalCount = entries.reduce((acc, [, cnt]) => acc + cnt, 0);

  // Power-law exponent ensures main repertoire lines dominate 1-off sidelines
  // while preserving genuine variety when the player splits two openings.
  const exponent = ply <= 8 ? 2.0 : 1.75;
  const weighted = entries.map(([san, cnt]) => ({
    san,
    cnt,
    weight: Math.pow(cnt, exponent),
  }));
  const totalWeight = weighted.reduce((acc, w) => acc + w.weight, 0);

  let r = Math.random() * totalWeight;
  let chosen = weighted[0];
  for (const item of weighted) {
    r -= item.weight;
    if (r <= 0) {
      chosen = item;
      break;
    }
  }

  const probeChess = new Chess(fen);
  try {
    const moveObj = probeChess.move(chosen.san);
    if (moveObj) {
      const freqPct = Math.round((chosen.cnt / totalCount) * 100);
      return {
        san: moveObj.san,
        uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ""}`,
        source: "opening_book",
        engine: "opening_book",
        bookFrequencyPct: freqPct,
        commentary: `${pickRandom(persona.quotes.inBook)} (Joué ${freqPct}% du temps ici : ${moveObj.san})`,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function getEloCalibration(estimatedElo: number) {
  if (estimatedElo >= 2000) {
    return { maxWindowCp: 45, temperature: 13, slipScale: 0.2, slipMaxCp: 130 };
  }
  if (estimatedElo >= 1650) {
    return { maxWindowCp: 75, temperature: 19, slipScale: 0.35, slipMaxCp: 165 };
  }
  if (estimatedElo >= 1350) {
    return { maxWindowCp: 115, temperature: 27, slipScale: 0.5, slipMaxCp: 200 };
  }
  if (estimatedElo >= 1050) {
    return { maxWindowCp: 165, temperature: 36, slipScale: 0.7, slipMaxCp: 240 };
  }
  return { maxWindowCp: 225, temperature: 46, slipScale: 0.9, slipMaxCp: 300 };
}

/**
 * Tiers 2-4: Selects the Clone's move from pre-evaluated Multi-PV candidates
 * (powered by Stockfish 19 WASM in the browser, or TS minimax fallback).
 * Calibrated by real ELO + OpeningSetupDNA + 5-axis StyleVector + BehavioralDna.
 */
export function selectCloneMoveFromCandidates(
  fen: string,
  candidates: CandidateMoveAnalysis[],
  style: StyleVector,
  persona: PersonaConfig,
  ply: number,
  estimatedElo: number = 1500,
  engine: "stockfish19" | "ts_fallback" = "stockfish19"
): CloneMoveDecision | null {
  if (candidates.length === 0) return null;

  const activeColor = new Chess(fen).turn() as PlayerColor;
  const dna = style.behavioralDna;
  const effectiveElo = dna?.measuredElo ?? estimatedElo;
  const cal = getEloCalibration(effectiveElo);

  // Anti-absurdity guard: if a forced mate-in-1 / forced mate is on the board (and ELO >= 1000), take it!
  if (effectiveElo >= 1000 && candidates[0].evalActiveCp >= 9300) {
    const mateMove = candidates[0];
    return {
      san: mateMove.san,
      uci: mateMove.uci,
      source: "style_engine",
      engine,
      candidateInfo: mateMove,
      commentary: pickRandom(persona.quotes.check),
    };
  }

  // Filter out candidates that walk into forced mate when safe moves exist
  const nonMateCandidates = candidates.filter((c) => c.evalActiveCp > -5000);
  const safeAll = nonMateCandidates.length > 0 ? nonMateCandidates : candidates;

  // Tier 2: OpeningSetupDNA fallback (plies 1..18) when exact FEN missed.
  // With Stockfish 19 depth-11 evaluations, enforce a strict tactical safety cap (<= 55cp)
  // so the Clone builds your signature setup WITHOUT hanging pieces or falling for tactics!
  const setupMap = dna?.openingSetup?.[activeColor];
  const setupCpCap = engine === "stockfish19" ? 55 : 95;
  if (ply <= 18 && setupMap && Object.keys(setupMap).length > 0) {
    const safeSetupMatches = safeAll
      .filter((c) => c.cpLoss <= setupCpCap && (setupMap[c.pieceDestKey] ?? 0) >= 0.25)
      .map((c) => {
        const freq = setupMap[c.pieceDestKey] ?? 0;
        const score = freq * 135 - c.cpLoss * 1.1;
        return { candidate: c, freq, score };
      })
      .sort((a, b) => b.score - a.score);

    if (safeSetupMatches.length > 0 && safeSetupMatches[0].score > 12) {
      const topSetup = safeSetupMatches[0];
      const setupPct = Math.round(topSetup.freq * 100);
      return {
        san: topSetup.candidate.san,
        uci: topSetup.candidate.uci,
        source: "opening_setup",
        engine,
        setupFrequencyPct: setupPct,
        candidateInfo: topSetup.candidate,
        commentary: `Hors théorie exacte, je construis mon schéma naturel : ${topSetup.candidate.san} (joué dans ${setupPct}% de mes ouvertures).`,
      };
    }
  }

  // Tier 3: Calibrated human-like inaccuracy (only after move 6 / ply 12, scaled by real ELO)
  const roll = Math.random();
  const slipProb =
    (style.blunderRate * 0.4 + style.inaccuracyRate * 0.18) * cal.slipScale;
  const triggersHumanSlip =
    safeAll.length > 2 && ply > 12 && roll < slipProb;

  if (triggersHumanSlip) {
    const slipPool = safeAll.filter(
      (c, idx) => idx >= 1 && c.cpLoss >= 45 && c.cpLoss <= cal.slipMaxCp
    );
    if (slipPool.length > 0) {
      slipPool.sort((a, b) => {
        const aStyleMatch =
          style.aggression >= 60
            ? Number(a.isAggressivePush || a.isCapture)
            : Number(a.isQuiet);
        const bStyleMatch =
          style.aggression >= 60
            ? Number(b.isAggressivePush || b.isCapture)
            : Number(b.isQuiet);
        return bStyleMatch - aStyleMatch;
      });
      const chosenSlip = slipPool[0];
      return {
        san: chosenSlip.san,
        uci: chosenSlip.uci,
        source: "human_imprecision",
        engine,
        candidateInfo: chosenSlip,
        commentary: pickRandom(persona.quotes.blunderPlayed),
      };
    }
  }

  // Tier 4: ELO-calibrated, style-steered Multi-PV selection
  const viable = safeAll.filter((c) => c.cpLoss <= cal.maxWindowCp);
  const pool = viable.length > 0 ? viable : safeAll.slice(0, 2);

  const aggBias = (style.aggression - 50) * 0.52;
  const compBias = (style.complexity - 50) * 0.48;
  const solBias = (style.solidity - 50) * 0.42;

  const weights = pool.map((c) => {
    let styleBonusCp = 0;

    if (c.isAggressivePush || c.isCheck) styleBonusCp += aggBias;
    if (c.isCapture && !c.isTrade) styleBonusCp += aggBias * 0.45;
    if (c.isTrade) styleBonusCp -= compBias;
    if (c.isCastle || c.isQuiet) styleBonusCp += solBias * 0.45;

    if (dna) {
      if (c.castleSide === "kingside") {
        styleBonusCp += (dna.kingsideCastlePct - 45) * 0.6;
      } else if (c.castleSide === "queenside") {
        styleBonusCp += (dna.queensideCastlePct - 15) * 1.05;
      }
      if (c.isQueenTrade) {
        styleBonusCp += (dna.queenTradePct - 40) * 0.8;
      }
      if (c.isFianchetto && ply <= 20) {
        styleBonusCp += (dna.fianchettoPct - 25) * 0.65;
      }
      if (c.isWingPawnPush && ply <= 30) {
        styleBonusCp += (dna.wingPawnPushPct - 35) * 0.4;
      }
      if (ply <= 24 && setupMap && setupMap[c.pieceDestKey]) {
        styleBonusCp += setupMap[c.pieceDestKey] * 40;
      }
    }

    const effectiveScore = -c.cpLoss + styleBonusCp;
    return Math.exp(effectiveScore / cal.temperature);
  });

  const sumWeights = weights.reduce((a, b) => a + b, 0);
  let draw = Math.random() * sumWeights;
  let chosen = pool[0];
  for (let i = 0; i < pool.length; i++) {
    draw -= weights[i];
    if (draw <= 0) {
      chosen = pool[i];
      break;
    }
  }

  let commentary = pickRandom(persona.quotes.solidMove);
  if (chosen.isCheck) {
    commentary = pickRandom(persona.quotes.check);
  } else if (chosen.isAggressivePush) {
    commentary = pickRandom(persona.quotes.aggressiveMove);
  } else if (chosen.isCapture) {
    commentary = pickRandom(persona.quotes.capture);
  }

  return {
    san: chosen.san,
    uci: chosen.uci,
    source: "style_engine",
    engine,
    candidateInfo: chosen,
    commentary,
  };
}

/**
 * Synchronous fallback selector (used in Node tests or non-WASM environments).
 * In the browser, chess-worker-client.ts runs tryOpeningTrieMove -> Stockfish 19 WASM Multi-PV
 * -> selectCloneMoveFromCandidates for true 10-12 ply tactical fidelity.
 */
export function selectCloneMove(
  fen: string,
  style: StyleVector,
  openingBook: OpeningTrie,
  persona: PersonaConfig,
  ply: number,
  estimatedElo: number = 1500
): CloneMoveDecision | null {
  const bookMove = tryOpeningTrieMove(fen, openingBook, persona, ply);
  if (bookMove) return bookMove;

  const candidates = analyzeMultiPV(fen, 2, 12);
  return selectCloneMoveFromCandidates(
    fen,
    candidates,
    style,
    persona,
    ply,
    estimatedElo,
    "ts_fallback"
  );
}
