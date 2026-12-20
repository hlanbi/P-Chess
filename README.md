# P-Chess: Behavioral Chess Style Cloning & Training Arena

[![CI Quality & Security](https://github.com/hlanbi/P-Chess/actions/workflows/ci.yml/badge.svg)](https://github.com/hlanbi/P-Chess/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-pchess--six.vercel.app-10b981?style=flat-square)](https://pchess-six.vercel.app)

> **Live production app**: [https://pchess-six.vercel.app](https://pchess-six.vercel.app)
>
> Full-stack chess web application that models a player's behavioral DNA (`OpeningTrie`, 5-axis `StyleVector`, blunder profile, and tempo) from real games, executes the resulting AI Clone client-side in a dedicated Web Worker, and publishes a shareable challenge page (`/bot/[slug]`).
>
> *(Application web full-stack de clonage comportemental d'échecs : répertoire d'ouvertures réel, vecteur de style 5 axes, entraîneur de gaffes personnel et défis publics.)*

---

## 1. Core Features

- **Calibration Arena (`/play`)**
  - Play against a 5-level client-side engine running in a dedicated **Web Worker** ([`src/lib/chess.worker.ts`](src/lib/chess.worker.ts)) so the UI never freezes.
  - Real chess clocks (Unlimited, **Rapid 10+0**, **Blitz 5+0**, **Blitz 3+2**, **Bullet 1+0**) with flag detection ([`src/lib/time-controls.ts`](src/lib/time-controls.ts)) and full underpromotion support (`q`, `r`, `n`, `b`).
  - Post-game move-by-move replay (`<-` / `->`), comparative best-move arrows (red played vs green optimal), and annotated `.pgn` export (`[%eval]` + tactical glyphs `?! / ? / ??`) via [`src/lib/pgn-exporter.ts`](src/lib/pgn-exporter.ts).
- **Lichess & Chess.com Ingestion + Personal Blunder Trainer (`/games`)**
  - Automatic game import by username via [`POST /api/games/import-external`](src/app/api/games/import-external/route.ts), extracting real per-move thinking times from PGN `{ [%clk H:MM:SS] }` annotations ([`src/lib/pgn-importer.ts`](src/lib/pgn-importer.ts)).
  - Manual multi-PGN import and 1-click calibration preset packs.
  - **Personal Blunder Trainer** ([`src/lib/blunder-trainer.ts`](src/lib/blunder-trainer.ts)): automatically turns the player's own blunders and mistakes into interactive tactical puzzles.
- **Clone Lab, OpeningTrie Explorer & Bot-vs-Bot Duel Arena (`/clone`)**
  - Builds a probabilistic **OpeningTrie** (16 half-moves indexed by normalized FEN) and a 5-axis **StyleVector** (`Aggression`, `Solidity`, `Precision`, `Complexity`, `Speed`) in [`src/lib/clone-engine.ts`](src/lib/clone-engine.ts).
  - Interactive **OpeningTrie Explorer** ([`src/components/OpeningTrieExplorer.tsx`](src/components/OpeningTrieExplorer.tsx)) to navigate personal opening branches by frequency.
  - **Bot-vs-Bot Duel Arena** ([`src/components/CloneDuelArena.tsx`](src/components/CloneDuelArena.tsx)): pit your Clone against legendary presets (Tal, Karpov, Carlsen), public community clones, or imported Clone DNA `.json` files (Zod-validated), with 5D comparative radar and `.pgn` duel export.
  - Full Clone DNA `.json` export and `Public / Private` visibility toggle (`PATCH /api/bots`).
- **Public Clones Directory (`/clones`) & Shareable Challenge Page (`/bot/[slug]`)**
  - Community leaderboard with search, archetype filters, ELO / win-rate sorting, and 5-axis DNA bars ([`src/app/clones/page.tsx`](src/app/clones/page.tsx)).
  - Dedicated public challenge arena (`/bot/[slug]`) with live persona commentary, post-match 5D radar comparison, annotated `.pgn` export, server-verified challenge leaderboard, and dynamic per-bot OpenGraph cards ([`src/app/bot/[slug]/opengraph-image.tsx`](src/app/bot/%5Bslug%5D/opengraph-image.tsx)).

---

## 2. Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React 18 + Next.js App Router)"]
    UI["Pages: /play, /games, /clone, /clones, /bot/slug"]
    Worker["Dedicated Web Worker (chess.worker.ts)"]
    Engine["Alpha-Beta Multi-PV + Quiescence + OpeningTrie + StyleVector"]
    UI <--> Worker
    Worker --> Engine
  end

  subgraph Server["Vercel Serverless (Next.js 16.5 Turbopack)"]
    API["API Routes: /session, /games, /bots, /health"]
    Security["HMAC-SHA256 Cookies + scrypt + Zod 4 + Anti-Cheat Verifier"]
    OG["Dynamic OG Cards (/bot/slug/opengraph-image)"]
    API --> Security
  end

  subgraph External["Persistence & External APIs"]
    Neon["Neon Serverless PostgreSQL (Prisma 5)"]
    ChessAPIs["Lichess & Chess.com Public APIs"]
  end

  UI <-->|HTTPS + HttpOnly Cookie| API
  API <-->|Pooled + Direct URL| Neon
  OG -->|Read Public Bot| Neon
  API -->|Import PGN + %clk| ChessAPIs
```

| Layer | Technology | Key Files |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.5 (App Router, Turbopack), React 18, TypeScript 5.6 | [`next.config.mjs`](next.config.mjs), `src/app/*` |
| **Database & ORM** | Prisma 5 + SQLite (local dev) / Neon PostgreSQL (prod) | [`prisma/schema.prisma`](prisma/schema.prisma), [`prisma/schema.postgres.prisma`](prisma/schema.postgres.prisma) |
| **Chess Engine & Worker** | `chess.js` + Alpha-Beta Multi-PV + Recursive Quiescence Search | [`src/lib/chess-engine.ts`](src/lib/chess-engine.ts), [`src/lib/chess.worker.ts`](src/lib/chess.worker.ts) |
| **Style Cloning & Puzzles** | `OpeningTrie` + 5D `StyleVector` + `BlunderTrainer` | [`src/lib/clone-engine.ts`](src/lib/clone-engine.ts), [`src/lib/blunder-trainer.ts`](src/lib/blunder-trainer.ts) |
| **Security & Validation** | HMAC-SHA256 (`timingSafeEqual`), `scrypt`, Zod 4.6, OWASP Headers | [`src/lib/session.ts`](src/lib/session.ts), [`src/lib/validations.ts`](src/lib/validations.ts) |
| **Testing & CI** | Node Test Runner (Unit + API Integration) + Playwright Chromium E2E | [`tests/`](tests/), [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

---

## 3. Security & Verification

- **Authentication & Sessions**: Guest-first `HttpOnly` / `Secure` / `SameSite=lax` cookies signed with HMAC-SHA256 and constant-time comparison; optional account lock uses `scrypt` with random 16-byte salt and password-fingerprint session rotation ([`src/lib/session.ts`](src/lib/session.ts)).
- **Server-Authoritative Integrity**: `POST /api/games` recomputes move legality and telemetry server-side; `POST /api/bots/[slug]` validates PGN legality and checkmate/draw outcomes server-side to prevent forged leaderboard wins.
- **OWASP HTTP Headers**: Strict `CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` verified automatically in integration tests.
- **Automated CI Pipeline** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):
  1. `npm audit --omit=dev --audit-level=high` (`0` vulnerabilities)
  2. `npm run prisma:validate` (both SQLite & PostgreSQL schemas)
  3. `npm test` (12 unit & security tests across 8 suites)
  4. `npm run typecheck` (`tsc --noEmit`) & `npm run lint` (ESLint 9 strict React rules)
  5. `npm run build` (production Turbopack build)
  6. `npm run test:integration` (live HTTP API + DB + OWASP headers + OpenGraph check)
  7. `npm run test:e2e` (full Playwright Chromium journey with 0 console/page/5xx errors)

---

## 4. Engineering Trade-offs & Known Limitations

Every architecture decision has trade-offs; here are the deliberate compromises made for v1 and their planned evolution:

1. **Client-Side Heuristic Engine vs. Stockfish WASM / Neural Models (Maia)**
   - *Trade-off*: P-Chess runs a lightweight TypeScript alpha-beta + recursive quiescence search in a Web Worker (`0` server GPU/compute cost, instant startup, zero CSP `wasm-unsafe-eval` relaxation).
   - *Limitation*: While `OpeningTrie` reproduces opening habits accurately, midgame/endgame tactical depth is capped compared to Stockfish or Maia neural networks (noticeable for players above ~1500 Elo).
   - *Next step (v2)*: Add an optional Stockfish WASM / Maia ONNX backend inside `chess.worker.ts` for deep blunder analysis and higher-Elo human move prediction.
2. **In-Memory Rate Limiting on Serverless**
   - *Trade-off*: [`src/lib/rate-limit.ts`](src/lib/rate-limit.ts) uses an OOM-bounded in-memory `Map` (`MAX_BUCKETS = 5000`) with zero external service dependency.
   - *Limitation*: In multi-instance Vercel serverless environments, state is per-isolate rather than globally shared.
   - *Next step (v2)*: Back rate limiting with Upstash Redis before scaling public traffic.
3. **French-Only UI**
   - *Limitation*: The UI copy and persona commentary are currently written in French (`lang="fr"`). Internationalizing to `EN / FR` is the top priority before wider community outreach.
4. **React 18 on Next.js 16**
   - *Limitation*: React 18.3 is pinned for compatibility with `react-chessboard@4.7.2` (Next.js 16 deprecates React 18 ahead of Next.js 17). Upgrading to React 19 + `react-chessboard@5` is straightforward when ready.

---

## 5. Local Setup & Commands

### Prerequisites
- **Node.js** `24.x` (see [`.nvmrc`](.nvmrc))

### Installation
```bash
npm install
cp .env.example .env
npx prisma db push
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Verification Scripts
```bash
npm run prisma:validate   # Validate SQLite & PostgreSQL Prisma schemas
npm test                  # Unit & security tests (Node test runner)
npm run typecheck         # TypeScript strict check
npm run lint              # ESLint 9 (Next.js + strict React rules)
npm run build             # Production build
npm run test:integration  # Live API + Prisma + OWASP headers tests
npm run test:e2e          # Playwright Chromium full-journey E2E test
```

### Production Deployment
See [`DEPLOY.md`](DEPLOY.md) for Vercel + Neon PostgreSQL deployment (`npm run build:postgres` is pre-configured in [`vercel.json`](vercel.json)) and health verification via `GET /api/health`.
