import { Chess } from "chess.js";
import { analyzeMultiPV, type CandidateMoveAnalysis } from "./chess-engine";
import { detectOpening, normalizeFen } from "./openings";
import type {
  GameSummaryStats,
  MoveTelemetry,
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

/**
 * Aggregates a player's recorded games to construct their complete Clone Profile:
 * - OpeningTrie (exact move frequencies in the first 16 plies)
 * - 5-axis StyleVector + ACPL & blunder rates
 * - Archetype & PersonaEngine configuration with contextual trash-talk quotes
 */
export function buildBotProfileFromGames(
  games: GameInputForClone[],
  displayName: string
): CloneBuildOutput {
  const gamesAnalyzed = games.length;
  const confidence = clamp(gamesAnalyzed * 20, 15, 98);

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

  let sumAggression = 0;
  let sumSolidity = 0;
  let sumComplexity = 0;
  let sumSpeed = 0;
  let totalPlayerMoves = 0;
  let totalCpLoss = 0;
  let totalBlunders = 0;
  let totalInaccuracies = 0;

  const phaseLoss = {
    opening: { loss: 0, count: 0 },
    middlegame: { loss: 0, count: 0 },
    endgame: { loss: 0, count: 0 },
  };

  for (const game of games) {
    const pColor = game.playerColor === "b" ? "b" : "w";
    sumAggression += game.summaryStats?.aggressionScore ?? 50;
    sumSolidity += game.summaryStats?.solidityScore ?? 50;
    sumComplexity += game.summaryStats?.complexityScore ?? 50;
    sumSpeed += game.summaryStats?.speedScore ?? 50;

    // Replay game to populate OpeningTrie for the first 16 plies
    const chess = new Chess();
    try {
      chess.loadPgn(game.pgn);
    } catch {
      continue;
    }

    const historyVerbose = chess.history({ verbose: true });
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

    // Populate OpeningTrie
    const replay = new Chess();
    const maxBookPly = Math.min(historyVerbose.length, 16);
    for (let i = 0; i < maxBookPly; i++) {
      const turnColor = replay.turn() as PlayerColor;
      const moveSan = historyVerbose[i].san;
      if (turnColor === pColor) {
        const normFen = normalizeFen(replay.fen());
        if (!openingBook[normFen]) {
          openingBook[normFen] = {};
        }
        openingBook[normFen][moveSan] =
          (openingBook[normFen][moveSan] ?? 0) + 1;
      }
      replay.move(moveSan);
    }

    // Aggregate move-level telemetry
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

  const acpl =
    totalPlayerMoves > 0 ? Math.round(totalCpLoss / totalPlayerMoves) : 42;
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
      : 0.08;
  const inaccuracyRate =
    totalPlayerMoves > 0
      ? Number(
          Math.min(
            0.45,
            Math.max(0.05, totalInaccuracies / totalPlayerMoves)
          ).toFixed(3)
        )
      : 0.15;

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
  };

  // Estimate ELO from precision, ACPL and blunderRate
  const rawElo =
    850 +
    precision * 13.5 -
    blunderRate * 950 +
    Math.min(120, gamesAnalyzed * 12);
  const estimatedElo = clamp(rawElo / 10, 80, 235) * 10;

  const favoriteOpenings: OpeningSummaryItem[] = Array.from(
    openingMap.values()
  )
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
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
  source: "opening_book" | "style_engine" | "human_imprecision";
  bookFrequencyPct?: number;
  candidateInfo?: CandidateMoveAnalysis;
  commentary: string;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Core Move Selector for the Clone Bot during a live game against the user or a challenger friend.
 * Combines:
 * 1) Probabilistic OpeningTrie lookup (exact reproduction of the user's opening repertoire)
 * 2) Multi-PV candidate scoring weighted by the user's StyleVector (Aggression, Solidity, Complexity, Precision)
 * 3) Calibrated human-like imprecision injection matching the user's historical blunder/inaccuracy rate
 * 4) Dynamic PersonaEngine commentary bubble
 */
export function selectCloneMove(
  fen: string,
  style: StyleVector,
  openingBook: OpeningTrie,
  persona: PersonaConfig,
  ply: number
): CloneMoveDecision | null {
  // 1. Check OpeningTrie during the first 18 plies
  if (ply <= 18) {
    const normFen = normalizeFen(fen);
    const bookMoves = openingBook[normFen];
    if (bookMoves && Object.keys(bookMoves).length > 0) {
      const entries = Object.entries(bookMoves);
      const totalCount = entries.reduce((acc, [, cnt]) => acc + cnt, 0);
      let r = Math.random() * totalCount;
      let chosenSan = entries[0][0];
      let chosenCount = entries[0][1];

      for (const [san, cnt] of entries) {
        r -= cnt;
        if (r <= 0) {
          chosenSan = san;
          chosenCount = cnt;
          break;
        }
      }

      const chess = new Chess(fen);
      try {
        const moveObj = chess.move(chosenSan);
        if (moveObj) {
          const freqPct = Math.round((chosenCount / totalCount) * 100);
          return {
            san: moveObj.san,
            uci: `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ""}`,
            source: "opening_book",
            bookFrequencyPct: freqPct,
            commentary: `${pickRandom(persona.quotes.inBook)} (Joué ${freqPct}% du temps ici : ${moveObj.san})`,
          };
        }
      } catch {
        // Fallback to engine if book move wasn't applicable
      }
    }
  }

  // 2. Multi-PV evaluation
  const candidates = analyzeMultiPV(fen, 2, 8);
  if (candidates.length === 0) return null;

  // 3. Determine whether a characteristic human inaccuracy/blunder occurs on this move
  const roll = Math.random();
  const triggersHumanSlip =
    candidates.length > 2 &&
    ply > 8 &&
    roll < style.blunderRate * 0.65 + style.inaccuracyRate * 0.35;

  if (triggersHumanSlip) {
    // Pick a plausible human-like second/third choice (cpLoss between 35 and 220) matching style
    const slipPool = candidates.filter(
      (c, idx) => idx >= 1 && c.cpLoss >= 30 && c.cpLoss <= 240
    );
    if (slipPool.length > 0) {
      // Aggressive players blunder by pushing/attacking; solid players by playing too passively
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
        candidateInfo: chosenSlip,
        commentary: pickRandom(persona.quotes.blunderPlayed),
      };
    }
  }

  // 4. Score candidates using the player's StyleVector
  // Temperature derived from precision (High precision -> small T -> prefers low cpLoss)
  const temperature = Math.max(18, 125 - style.precision * 1.05);
  const aggBias = (style.aggression - 50) * 0.85;
  const compBias = (style.complexity - 50) * 0.75;
  const solBias = (style.solidity - 50) * 0.65;

  const weights = candidates.map((c) => {
    let styleBonusCp = 0;
    if (c.isAggressivePush || c.isCheck) styleBonusCp += aggBias;
    if (c.isCapture && !c.isTrade) styleBonusCp += aggBias * 0.5;
    if (c.isTrade) styleBonusCp -= compBias; // High complexity avoids equal trades
    if (c.isCastle || c.isQuiet) styleBonusCp += solBias * 0.5;

    const effectiveScore = -c.cpLoss + styleBonusCp;
    return Math.exp(effectiveScore / temperature);
  });

  const sumWeights = weights.reduce((a, b) => a + b, 0);
  let draw = Math.random() * sumWeights;
  let chosen = candidates[0];
  for (let i = 0; i < candidates.length; i++) {
    draw -= weights[i];
    if (draw <= 0) {
      chosen = candidates[i];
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
    candidateInfo: chosen,
    commentary,
  };
}
