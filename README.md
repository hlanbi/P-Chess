# P-Chess — Clonage Comportemental d'Échecs & Arène d'Entraînement

Application web fullstack permettant de modéliser l'ADN échiquéen d'un joueur (répertoire d'ouvertures réel, vecteur de style à 5 axes et taux d'imprécision humain), de s'entraîner sur ses propres gaffes et de partager un lien public de défi (`/bot/[slug]`).

---

## 1. Fonctionnalités Principales

- **Arène d'Étalonnage (`/play`)** :
  - Partie contre le moteur local (niveaux 1 à 5) exécuté dans un **Web Worker dédié** ([src/lib/chess.worker.ts](src/lib/chess.worker.ts)).
  - Pendule officielle (Sans limite, **Rapid 10+0**, **Blitz 5+0**, **Blitz 3+2**, **Bullet 1+0**) avec détection de chute au temps ([src/lib/time-controls.ts](src/lib/time-controls.ts)).
  - Support complet de la sous-promotion de pion (Dame, Tour, Cavalier, Fou).
- **Import Automatique Lichess & Chess.com (`/games`)** :
  - Récupération directe des dernières parties publiques par pseudo via [`POST /api/games/import-external`](src/app/api/games/import-external/route.ts).
  - Extraction des temps de réflexion réels depuis les annotations PGN `{ [%clk H:MM:SS] }` ([src/lib/pgn-importer.ts](src/lib/pgn-importer.ts)).
  - Import manuel multi-PGN et packs de démonstration (Tal, Karpov, Joueur de Club).
- **Replay Post-Partie & Entraîneur Tactique (« Corriger mes Gaffes »)** :
  - Navigation coup par coup (`←` / `→`) avec flèches comparatives sur l'échiquier (**rouge** = coup joué sous-optimal, **verte** = meilleur coup moteur).
  - Extraction automatique de puzzles personnalisés à partir des gaffes (`??`), erreurs (`?`) et imprécisions (`?!`) du joueur ([src/lib/blunder-trainer.ts](src/lib/blunder-trainer.ts)).
- **Laboratoire de Clonage IA (`/clone`) & Défi Public (`/bot/[slug]`)** :
  - Construction d'un arbre d'ouvertures personnel (`OpeningTrie` sur 16 demi-coups indexé par FEN normalisée) et d'un vecteur de style à 5 axes (`Aggression`, `Solidity`, `Precision`, `Complexity`, `Speed`) ([src/lib/clone-engine.ts](src/lib/clone-engine.ts)).
  - Contrôle de visibilité **Public / Privé** (`PATCH /api/bots`) et classement des défis (« Mur des Défis ») avec vérification d'intégrité côté serveur.

---

## 2. Stack Technique & Architecture

| Couche | Technologie | Fichiers clés |
| :--- | :--- | :--- |
| **Framework** | Next.js 14 (App Router), React 18, TypeScript 5 | `src/app/*`, `next.config.mjs` |
| **Base de données** | Prisma ORM + SQLite (local) / PostgreSQL (prod) | `prisma/schema.prisma`, `prisma/schema.postgres.prisma` |
| **Moteur & Web Worker** | `chess.js` + Minimax Alpha-Bêta Multi-PV + Quiescence | `src/lib/chess-engine.ts`, `src/lib/chess.worker.ts` |
| **Clonage & Puzzles** | `OpeningTrie` + `StyleVector` 5D + `BlunderTrainer` | `src/lib/clone-engine.ts`, `src/lib/blunder-trainer.ts` |
| **Sécurité & Auth** | Cookies HMAC-SHA256 (`timingSafeEqual`), `scrypt`, Zod, Rate-Limiter borné | `src/lib/session.ts`, `src/lib/rate-limit.ts`, `src/lib/validations.ts` |

---

## 3. Installation & Démarrage Local

### Prérequis
- **Node.js** `>= 20.x` (voir `.nvmrc`)

### Installation
```bash
npm install
cp .env.example .env
npx prisma db push
npm run dev
```

L'application est accessible sur `http://localhost:3000`.

---

## 4. Scripts & Vérifications

```bash
# Lancer la suite de tests unitaires (Node native test runner)
npm test

# Vérifier le typage TypeScript strict
npm run typecheck

# Exécuter le linter Next.js / ESLint
npm run lint

# Compiler le build de production
npm run build
```

---

## 5. Choix Techniques & Limites Connues

- **Moteur d'évaluation embarqué (`src/lib/chess-engine.ts`)** : Le moteur d'analyse est écrit en TypeScript pur (Minimax Alpha-Bêta avec tables pièce-case et recherche de quiescence sur les captures, profondeur 1–2) afin de fonctionner de manière synchrone côté serveur (API routes) et dans un Web Worker client sans dépendance binaire externe. Pour une analyse de niveau Grand Maître à profondeur 18+, il peut être remplacé par un worker `stockfish.wasm`.
- **Déploiement Production** : Pour un déploiement multi-instances (Vercel / Railway), utiliser le schéma PostgreSQL via `npm run build:postgres` (voir [DEPLOY.md](DEPLOY.md)).
