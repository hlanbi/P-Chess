export interface OpeningEntry {
  eco: string;
  name: string;
  moves: string[];
}

export const OPENING_BOOK: OpeningEntry[] = [
  { eco: "C50", name: "Partie Italienne (Giuoco Piano)", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"] },
  { eco: "C55", name: "Défense des Deux Cavaliers", moves: ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6"] },
  { eco: "C60", name: "Partie Espagnole (Ruy Lopez)", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5"] },
  { eco: "C65", name: "Espagnole : Défense Berlinoise", moves: ["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6"] },
  { eco: "C42", name: "Défense Russe (Petrov)", moves: ["e4", "e5", "Nf3", "Nf6"] },
  { eco: "C44", name: "Partie Écossaise", moves: ["e4", "e5", "Nf3", "Nc6", "d4"] },
  { eco: "C30", name: "Gambit du Roi", moves: ["e4", "e5", "f4"] },
  { eco: "C25", name: "Partie Viennoise", moves: ["e4", "e5", "Nc3"] },
  { eco: "B20", name: "Défense Sicilienne", moves: ["e4", "c5"] },
  { eco: "B22", name: "Sicilienne : Variante Alapin", moves: ["e4", "c5", "c3"] },
  { eco: "B23", name: "Sicilienne Fermée", moves: ["e4", "c5", "Nc3"] },
  { eco: "B50", name: "Sicilienne Ouverte", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4"] },
  { eco: "B90", name: "Sicilienne : Variante Najdorf", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"] },
  { eco: "B70", name: "Sicilienne : Variante du Dragon", moves: ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "g6"] },
  { eco: "C00", name: "Défense Française", moves: ["e4", "e6"] },
  { eco: "C02", name: "Française : Variante d'Avance", moves: ["e4", "e6", "d4", "d5", "e5"] },
  { eco: "C11", name: "Française : Variante Classique", moves: ["e4", "e6", "d4", "d5", "Nc3", "Nf6"] },
  { eco: "B10", name: "Défense Caro-Kann", moves: ["e4", "c6"] },
  { eco: "B12", name: "Caro-Kann : Variante d'Avance", moves: ["e4", "c6", "d4", "d5", "e5"] },
  { eco: "B01", name: "Défense Scandinave", moves: ["e4", "d5"] },
  { eco: "B07", name: "Défense Pirc", moves: ["e4", "d6", "d4", "Nf6", "Nc3", "g6"] },
  { eco: "B02", name: "Défense Alekhine", moves: ["e4", "Nf6"] },
  { eco: "D06", name: "Gambit Dame", moves: ["d4", "d5", "c4"] },
  { eco: "D30", name: "Gambit Dame Refusé", moves: ["d4", "d5", "c4", "e6"] },
  { eco: "D10", name: "Défense Slave", moves: ["d4", "d5", "c4", "c6"] },
  { eco: "D20", name: "Gambit Dame Accepté", moves: ["d4", "d5", "c4", "dxc4"] },
  { eco: "D02", name: "Système de Londres", moves: ["d4", "d5", "Bf4"] },
  { eco: "A45", name: "Système de Londres (Indien)", moves: ["d4", "Nf6", "Bf4"] },
  { eco: "E60", name: "Défense Est-Indienne", moves: ["d4", "Nf6", "c4", "g6"] },
  { eco: "E20", name: "Défense Nimzo-Indienne", moves: ["d4", "Nf6", "c4", "e6", "Nc3", "Bb4"] },
  { eco: "D80", name: "Défense Grünfeld", moves: ["d4", "Nf6", "c4", "g6", "Nc3", "d5"] },
  { eco: "A80", name: "Défense Hollandaise", moves: ["d4", "f5"] },
  { eco: "A10", name: "Ouverture Anglaise", moves: ["c4"] },
  { eco: "A04", name: "Ouverture Réti", moves: ["Nf3"] },
  { eco: "A00", name: "Ouverture du Fianchetto", moves: ["g3"] },
];

/**
 * Normalizes a FEN string by stripping the halfmove clock and fullmove number,
 * keeping [board, activeColor, castlingRights, enPassant] for OpeningTrie keys.
 */
export function normalizeFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return fen.trim();
  return `${parts[0]} ${parts[1]} ${parts[2]} -`;
}

/**
 * Finds the longest matching opening in OPENING_BOOK for a sequence of SAN moves.
 */
export function detectOpening(movesSan: string[]): { eco: string; name: string } {
  let bestMatch: OpeningEntry | null = null;

  for (const entry of OPENING_BOOK) {
    if (movesSan.length < entry.moves.length) continue;
    let matches = true;
    for (let i = 0; i < entry.moves.length; i++) {
      if (movesSan[i] !== entry.moves[i]) {
        matches = false;
        break;
      }
    }
    if (matches && (!bestMatch || entry.moves.length > bestMatch.moves.length)) {
      bestMatch = entry;
    }
  }

  if (bestMatch) {
    return { eco: bestMatch.eco, name: `${bestMatch.name} (${bestMatch.eco})` };
  }

  if (movesSan.length === 0) {
    return { eco: "A00", name: "Position initiale" };
  }
  if (movesSan[0] === "e4") {
    return { eco: "B00", name: "Ouverture du Pion Roi (1.e4)" };
  }
  if (movesSan[0] === "d4") {
    return { eco: "D00", name: "Ouverture du Pion Dame (1.d4)" };
  }
  return { eco: "A00", name: `Ouverture Irrégulière (1.${movesSan[0]})` };
}
