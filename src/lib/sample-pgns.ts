import type { PlayerColor } from "@/types/chess";

export interface SampleGameItem {
  title: string;
  playerColor: PlayerColor;
  result: "1-0" | "0-1" | "1/2-1/2";
  pgn: string;
  avgMoveTimeMs: number;
}

export interface StylePresetPack {
  id: string;
  name: string;
  nameFr: string;
  subtitle: string;
  subtitleFr: string;
  badge: string;
  badgeFr: string;
  description: string;
  descriptionFr: string;
  games: SampleGameItem[];
}

export const STYLE_PRESET_PACKS: StylePresetPack[] = [
  {
    id: "romantic_attacker",
    name: "Romantic Attacker Pack",
    nameFr: "Pack « Attaquant Romantique »",
    subtitle: "King's Gambit, Aggressive Italian & Open Sicilian",
    subtitleFr: "Gambit du Roi, Italienne Offensive & Sicilienne Ouverte",
    badge: "High Aggression • Tactical",
    badgeFr: "Haute Agressivité • Tactique",
    description:
      "3 ultra-aggressive games featuring sacrifices, direct kingside attacks, and maximum tactical complexity.",
    descriptionFr:
      "3 parties ultra-offensives avec sacrifices, attaques directes sur le roi et recherche maximale de complications.",
    games: [
      {
        title: "Gambit du Roi : Attaque directe sur f7",
        playerColor: "w",
        result: "1-0",
        avgMoveTimeMs: 2400,
        pgn: `[Event "Calibration Attack #1"]
[Result "1-0"]

1. e4 e5 2. f4 exf4 3. Nf3 g5 4. Bc4 g4 5. O-O gxf3 6. Qxf3 Qf6 7. e5 Qxe5 8. d3 Bh6 9. Nc3 Ne7 10. Bd2 Nbc6 11. Rae1 Qf5 12. Nd5 Kd8 13. Bc3 Rg8 14. Bf6 Bg5 15. Bxe7+ Nxe7 16. Nxe7 Bxe7 17. Qxf4 Qxf4 18. Rxf4 1-0`,
      },
      {
        title: "Partie Italienne : Poussée centrale d4",
        playerColor: "w",
        result: "1-0",
        avgMoveTimeMs: 2700,
        pgn: `[Event "Calibration Attack #2"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Bxc3 9. d5 Bf6 10. Re1 Ne7 11. Rxe4 d6 12. Bg5 Bxg5 13. Nxg5 O-O 14. Nxh7 Bf5 15. Rh4 Ng6 16. Rh5 1-0`,
      },
      {
        title: "Défense Sicilienne : Contre-attaque Najdorf",
        playerColor: "b",
        result: "0-1",
        avgMoveTimeMs: 2600,
        pgn: `[Event "Calibration Attack #3"]
[Result "0-1"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7 11. g4 b5 12. g5 b4 13. Ne2 Ne8 14. f4 a5 15. f5 a4 16. fxe6 axb3 17. cxb3 fxe6 0-1`,
      },
    ],
  },
  {
    id: "granite_fortress",
    name: "Positional Fortress Pack",
    nameFr: "Pack « Forteresse Positionnelle »",
    subtitle: "London System, Caro-Kann & Queen's Gambit Declined",
    subtitleFr: "Système de Londres, Caro-Kann & Espagnole Solide",
    badge: "High Solidity • Precision",
    badgeFr: "Haute Solidité • Précision",
    description:
      "3 structured games prioritizing king safety, key square control, and clean strategic exchanges.",
    descriptionFr:
      "3 parties structurées privilégiant la sécurité du roi, le contrôle des cases clés et les échanges stratégiques propres.",
    games: [
      {
        title: "Système de Londres : Maîtrise du centre",
        playerColor: "w",
        result: "1-0",
        avgMoveTimeMs: 6200,
        pgn: `[Event "Calibration Solid #1"]
[Result "1-0"]

1. d4 d5 2. Bf4 Nf6 3. e3 c5 4. c3 Nc6 5. Nd2 e6 6. Ngf3 Bd6 7. Bg3 O-O 8. Bd3 b6 9. O-O Bb7 10. Qe2 Ne7 11. Rfe1 Ne4 12. Bxd6 Qxd6 13. Rad1 Nxd2 14. Rxd2 Ng6 15. Bxg6 hxg6 1-0`,
      },
      {
        title: "Défense Caro-Kann : Structure compacte",
        playerColor: "b",
        result: "1/2-1/2",
        avgMoveTimeMs: 6800,
        pgn: `[Event "Calibration Solid #2"]
[Result "1/2-1/2"]

1. e4 c6 2. d4 d5 3. exd5 cxd5 4. Bd3 Nc6 5. c3 Nf6 6. Bf4 Bg4 7. Qb3 Qd7 8. Nd2 e6 9. Ngf3 Bxf3 10. Nxf3 Bd6 11. Bxd6 Qxd6 12. O-O O-O 13. Rfe1 Rab8 14. Ne5 b5 1/2-1/2`,
      },
      {
        title: "Gambit Dame Refusé : Jeu prophylactique",
        playerColor: "w",
        result: "1-0",
        avgMoveTimeMs: 5900,
        pgn: `[Event "Calibration Solid #3"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 13. dxe5 Nxe5 14. Nxe5 Qxe5 1-0`,
      },
    ],
  },
  {
    id: "blitz_instinct",
    name: "Blitz Instinct Pack",
    nameFr: "Pack « Joueur d'Instinct / Blitzkrieg »",
    subtitle: "Dynamic Scandinavian, Vienna Game & Sicilian Dragon",
    subtitleFr: "Scandinave Dynamique, Viennoise & Dragon",
    badge: "Fast Pace • High Risk",
    badgeFr: "Cadence Rapide • Risque Élevé",
    description:
      "3 high-speed intuitive games mixing surprising creative moves with realistic human tactical inaccuracies.",
    descriptionFr:
      "3 parties jouées au feeling à haute vitesse, mêlant coups créatifs surprenants et quelques imprécisions tactiques humaines.",
    games: [
      {
        title: "Défense Scandinave : Sortie rapide de Dame",
        playerColor: "b",
        result: "0-1",
        avgMoveTimeMs: 1450,
        pgn: `[Event "Calibration Blitz #1"]
[Result "0-1"]

1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 Bf5 6. Bc4 e6 7. Bd2 c6 8. Qe2 Bb4 9. O-O-O Nbd7 10. a3 Bxc3 11. Bxc3 Qc7 12. Ne5 Nd5 13. Bd2 Nxe5 14. dxe5 O-O-O 0-1`,
      },
      {
        title: "Partie Viennoise : Poussée f4 rapide",
        playerColor: "w",
        result: "1-0",
        avgMoveTimeMs: 1600,
        pgn: `[Event "Calibration Blitz #2"]
[Result "1-0"]

1. e4 e5 2. Nc3 Nf6 3. f4 d5 4. fxe5 Nxe4 5. Nf3 Bc5 6. d4 Bb4 7. Bd2 Nxd2 8. Qxd2 O-O 9. Bd3 c5 10. O-O cxd4 11. Nxd4 Nc6 12. Nxc6 bxc6 13. Kh1 Qe7 1-0`,
      },
      {
        title: "Sicilienne Dragon : Roques opposés",
        playerColor: "b",
        result: "0-1",
        avgMoveTimeMs: 1550,
        pgn: `[Event "Calibration Blitz #3"]
[Result "0-1"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 g6 6. Be3 Bg7 7. f3 O-O 8. Qd2 Nc6 9. Bc4 Bd7 10. O-O-O Rc8 11. Bb3 Ne5 12. h4 h5 13. Bg5 Rc5 0-1`,
      },
    ],
  },
];
