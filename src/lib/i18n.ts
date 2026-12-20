import type { PersonaConfig, StyleVector } from "@/types/chess";
import type { CloneMoveDecision } from "@/lib/clone-engine";

export type Locale = "en" | "fr";

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "pchess_locale";

export function tx(locale: Locale, en: string, fr: string): string {
  return locale === "fr" ? fr : en;
}

const ARCHETYPE_EN_MAP: Record<string, string> = {
  "L'Attaquant Romantique": "The Romantic Attacker",
  "La Forteresse de Granit": "The Granite Fortress",
  "Le Blitzkrieg Instinctif": "The Instinctive Blitzkrieg",
  "Le Boa Positionnel": "The Positional Boa",
  "Le Magicien du Chaos": "The Chaos Magician",
  "Le Sniper Tactique": "The Tactical Sniper",
  "Le Stratège Solide": "The Solid Strategist",
  "L'Éclair de Blitz": "The Blitz Tactician",
  "Le Combattant Universel": "The Universal Fighter",
  "Le Maître du Chaos": "The Chaos Tactician",
};

const ARCHETYPE_SUBTITLE_EN_MAP: Record<string, string> = {
  "Sacrifices, colonne ouverte et assaut direct sur le Roi":
    "Sacrifices, open files, and direct king attacks",
  "Structure de fer, prophylaxie et zéro cadeau":
    "Iron pawn structure, prophylaxis, and zero concessions",
  "Pression au temps, jeu d'intuition et pièges rapides":
    "Clock pressure, intuitive play, and rapid tactical traps",
  "Étouffement stratégique et maîtrise des finales":
    "Strategic squeezing and endgame mastery",
  "Positions asymétriques et complications tactiques":
    "Asymmetric positions and tactical complications",
  "Calcul froid, punition immédiate des imprécisions":
    "Cold calculation and immediate punishment of inaccuracies",
  "Sacrifices intuitifs et chaos tactique permanent":
    "Intuitive sacrifices and relentless tactical chaos",
  "Prophylaxie totale et étouffement sans risque":
    "Total prophylaxis and risk-free positional squeezing",
  "Pression constante dans toutes les phases du jeu":
    "Relentless pressure across every phase of the game",
  "Précision chirurgicale et punition tactique":
    "Surgical precision and ruthless tactical punishment",
  "Défense solide, structure propre et jeu patient":
    "Solid defense, clean pawn structure, and patient play",
  "Cadence rapide, initiative constante et pression à la pendule":
    "Fast tempo, relentless initiative, and clock pressure",
  "Jeu équilibré capable d'attaquer comme de défendre":
    "Balanced play able to attack or defend on demand",
};

const TRAIT_EN_MAP: Record<string, string> = {
  "Chasseur de Roi (Haute Agressivité)": "King Hunter (High Aggression)",
  "Muraille Positionnelle": "Positional Fortress",
  "Équilibre Attaque / Défense": "Balanced Attack / Defense",
  "Refuse les échanges simplificateurs": "Avoids simplifying trades",
  "Aime simplifier vers des finales claires": "Simplifies into clean endgames",
  "Exécution ultra-rapide à l'instinct": "Ultra-fast intuitive execution",
  "Réflexion méthodique et calculée": "Methodical, calculated thinking",
  "Redoutable dès la sortie d'ouverture": "Dangerous right out of the opening",
  "Pic de dangerosité en milieu de jeu": "Peaks in sharp middlegames",
  "Chirurgical dans les fins de partie": "Surgical in endgames",
};

export function localizeArchetype(archetype: string, locale: Locale): string {
  if (locale === "fr") return archetype;
  return ARCHETYPE_EN_MAP[archetype] ?? archetype;
}

export function localizeArchetypeSubtitle(
  subtitle: string,
  locale: Locale
): string {
  if (locale === "fr") return subtitle;
  return ARCHETYPE_SUBTITLE_EN_MAP[subtitle] ?? subtitle;
}

export function localizeTrait(trait: string, locale: Locale): string {
  if (locale === "fr") return trait;
  return TRAIT_EN_MAP[trait] ?? trait;
}

export function localizeBotName(botName: string, locale: Locale): string {
  if (locale === "fr") return botName;
  if (botName.startsWith("Clone de ")) {
    return `${botName.slice("Clone de ".length)}'s Clone`;
  }
  if (botName.startsWith("Clone d'")) {
    return `${botName.slice("Clone d'".length)}'s Clone`;
  }
  return botName;
}

export function localizeTimeControlLabel(label: string, locale: Locale): string {
  if (locale === "fr") return label;
  if (label === "Sans limite") return "Unlimited";
  return label.replace("Rapide", "Rapid");
}

export function extractOwnerNameFromBotName(botName: string): string {
  if (botName.startsWith("Clone de ")) return botName.slice("Clone de ".length);
  if (botName.startsWith("Clone d'")) return botName.slice("Clone d'".length);
  if (botName.endsWith("'s Clone")) return botName.slice(0, -"'s Clone".length);
  return botName;
}

export function localizeCloneBio(
  params: {
    botName: string;
    estimatedElo: number;
    styleVector: StyleVector;
    personaConfig: PersonaConfig;
  },
  locale: Locale
): string {
  if (locale === "fr") return params.personaConfig.bio;
  const owner = extractOwnerNameFromBotName(params.botName);
  const arch = localizeArchetype(
    params.personaConfig.archetypeTitle,
    "en"
  ).toLowerCase();
  const topOpening =
    params.personaConfig.favoriteOpenings?.[0]?.name ?? "my signature lines";
  return `I am ${owner}'s AI chess twin (~${params.estimatedElo} ELO). Calibrated from real games: ${arch}, specialist in ${topOpening}, with an aggression index of ${params.styleVector.aggression}/100 and ${params.styleVector.precision}% accuracy.`;
}

export function localizeCloneGreeting(
  botName: string,
  personaConfig: PersonaConfig | undefined,
  locale: Locale
): string {
  if (locale === "fr") {
    return (
      personaConfig?.quotes?.greeting?.[0] ??
      `Prêt à affronter ${botName} ?`
    );
  }
  const owner = extractOwnerNameFromBotName(botName);
  const topOpening = personaConfig?.favoriteOpenings?.[0]?.name;
  return topOpening
    ? `Hey! I'm ${owner}'s AI Clone. Ready to face my repertoire (${topOpening})?`
    : `Hey! I'm ${owner}'s AI Clone. Make your opening move and test my style.`;
}

export function localizeCloneDecisionCommentary(
  decision: CloneMoveDecision,
  ownerName: string,
  style: StyleVector,
  locale: Locale
): string {
  if (locale === "fr") return decision.commentary;

  if (decision.source === "opening_book") {
    const pct = decision.bookFrequencyPct ?? 100;
    return `Straight from ${ownerName}'s opening repertoire! (Played ${pct}% of the time here: ${decision.san})`;
  }

  if (decision.source === "human_imprecision") {
    return `Oops, played a bit too fast on instinct (${decision.san}) - faithful to ${ownerName}'s human error profile.`;
  }

  if (decision.candidateInfo?.isCheck) {
    return `Check! (${decision.san}) Taking the initiative is part of ${ownerName}'s signature style.`;
  }
  if (decision.candidateInfo?.isCapture) {
    return `Capturing with ${decision.san} - raising the tactical tension on the board.`;
  }
  if (decision.candidateInfo?.isAggressivePush) {
    return `Forward pressure with ${decision.san} (aggression ${style.aggression}/100) - opening lines!`;
  }
  return `Solid consolidation with ${decision.san} (solidity ${style.solidity}/100) - keeping control of the position.`;
}
