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

const OPENING_EN_MAP: Record<string, string> = {
  "Partie Italienne (Giuoco Piano)": "Italian Game (Giuoco Piano)",
  "Défense des Deux Cavaliers": "Two Knights Defense",
  "Partie Espagnole (Ruy Lopez)": "Ruy Lopez (Spanish Opening)",
  "Espagnole : Défense Berlinoise": "Ruy Lopez: Berlin Defense",
  "Défense Russe (Petrov)": "Petrov's Defense",
  "Partie Écossaise": "Scotch Game",
  "Gambit du Roi": "King's Gambit",
  "Partie Viennoise": "Vienna Game",
  "Défense Sicilienne": "Sicilian Defense",
  "Sicilienne : Variante Alapin": "Sicilian Defense: Alapin Variation",
  "Sicilienne Fermée": "Closed Sicilian",
  "Sicilienne Ouverte": "Open Sicilian",
  "Sicilienne : Variante Najdorf": "Sicilian Defense: Najdorf Variation",
  "Sicilienne : Variante du Dragon": "Sicilian Defense: Dragon Variation",
  "Défense Française": "French Defense",
  "Française : Variante d'Avance": "French Defense: Advance Variation",
  "Française : Variante Classique": "French Defense: Classical Variation",
  "Défense Caro-Kann": "Caro-Kann Defense",
  "Caro-Kann : Variante d'Avance": "Caro-Kann Defense: Advance Variation",
  "Défense Scandinave": "Scandinavian Defense",
  "Défense Pirc": "Pirc Defense",
  "Défense Alekhine": "Alekhine's Defense",
  "Gambit Dame": "Queen's Gambit",
  "Gambit Dame Refusé": "Queen's Gambit Declined",
  "Défense Slave": "Slav Defense",
  "Gambit Dame Accepté": "Queen's Gambit Accepted",
  "Système de Londres": "London System",
  "Système de Londres (Indien)": "London System (Indian)",
  "Défense Est-Indienne": "King's Indian Defense",
  "Défense Nimzo-Indienne": "Nimzo-Indian Defense",
  "Défense Grünfeld": "Grünfeld Defense",
  "Défense Hollandaise": "Dutch Defense",
  "Ouverture Anglaise": "English Opening",
  "Ouverture Réti": "Réti Opening",
  "Ouverture du Fianchetto": "King's Fianchetto Opening",
  "Position initiale": "Starting Position",
  "Ouverture du Pion Roi (1.e4)": "King's Pawn Opening (1.e4)",
  "Ouverture du Pion Dame (1.d4)": "Queen's Pawn Opening (1.d4)",
};

export function localizeOpeningName(openingName: string, locale: Locale): string {
  if (locale === "fr") return openingName;
  const ecoMatch = openingName.match(/^(.*)\s(\([A-E]\d{2}\))$/);
  if (ecoMatch) {
    const base = ecoMatch[1];
    const eco = ecoMatch[2];
    const translated = OPENING_EN_MAP[base];
    return translated ? `${translated} ${eco}` : openingName;
  }
  return OPENING_EN_MAP[openingName] ?? openingName;
}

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
  const rawTopOpening = params.personaConfig.favoriteOpenings?.[0]?.name;
  const topOpening = rawTopOpening
    ? localizeOpeningName(rawTopOpening, "en")
    : "my signature lines";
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
  const rawTopOpening = personaConfig?.favoriteOpenings?.[0]?.name;
  const topOpening = rawTopOpening
    ? localizeOpeningName(rawTopOpening, "en")
    : null;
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

  if (decision.source === "opening_setup") {
    const pct = decision.setupFrequencyPct ?? 50;
    return `Out of exact book, building ${ownerName}'s signature setup: ${decision.san} (played in ${pct}% of openings).`;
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
