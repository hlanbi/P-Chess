<div align="center">

<img src="public/logo.png" alt="P-Chess Logo" width="88" height="88" />

# P-CHESS

### Clone Your Chess Playing Style. Share Your AI Double.

*An interactive full-stack chess lab that models your opening repertoire, 5-axis behavioral DNA, and blunder profile from real games, then lets friends challenge your AI Clone in the browser.*

<p>
  <a href="https://pchess-six.vercel.app">
    <img src="https://img.shields.io/badge/LIVE_DEMO-pchess--six.vercel.app-10b981?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo" />
  </a>
  <a href="https://github.com/hlanbi/P-Chess/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/hlanbi/P-Chess/ci.yml?style=for-the-badge&label=CI%20%26%20E2E" alt="CI Status" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/Next.js_16.5-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16.5" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Prisma_5-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma" />
  <img src="https://img.shields.io/badge/Neon_PostgreSQL-00E599?style=flat-square&logo=postgresql&logoColor=000" alt="Neon PostgreSQL" />
  <img src="https://img.shields.io/badge/Playwright_E2E-2EAD33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright" />
  <img src="https://img.shields.io/badge/npm_audit-0_vulnerabilities-10b981?style=flat-square" alt="0 vulnerabilities" />
</p>

<p>
  <a href="#try-it-in-30-seconds">Try in 30s</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#what-it-does">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#engineering-trade-offs--roadmap">Trade-offs</a> ·
  <a href="#run-locally">Run Locally</a>
</p>

<br />

<a href="https://pchess-six.vercel.app">
  <img src="docs/screenshots/public-challenge-en.png" alt="P-Chess Public Clone Challenge Arena with 5D Style Radar" width="100%" />
</a>

</div>

---

## Try It in 30 Seconds

No account or email required (English by default with a live **`EN | FR`** switcher in the header). Open **[pchess-six.vercel.app](https://pchess-six.vercel.app)** and follow 3 steps:

| 1. Feed Your Games | 2. Build Your AI Clone | 3. Challenge & Compare |
| :--- | :--- | :--- |
| Go to **`Games & Import`** (`/games`), enter your **Lichess** or **Chess.com** username, or click a **1-Click Style Pack** (Romantic Attacker, Positional Fortress, Blitz Instinct). | Open **`My AI Clone`** (`/clone`) and click **`Generate my AI Clone`**. Your `OpeningTrie` and 5-axis `StyleVector` are computed instantly. | Share your public **`/bot/[slug]`** link with friends, test your Clone in the **Bot-vs-Bot Duel Arena**, or browse **`/clones`**. |

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>Clone Lab & 5D StyleVector (<code>/clone</code>)</strong><br />
      <sub>Estimated ELO, archetype bio, 5-axis radar, OpeningTrie Explorer, JSON DNA export, and Bot-vs-Bot Duel Arena.</sub>
      <br /><br />
      <img src="docs/screenshots/clone-lab-en.png" alt="P-Chess Clone Lab" />
    </td>
    <td width="50%">
      <strong>Calibration Arena (<code>/play</code>)</strong><br />
      <sub>Bias-free live game against the Web Worker engine with real clocks (Bullet, Blitz, Rapid) and post-game move replay.</sub>
      <br /><br />
      <img src="docs/screenshots/play-arena-en.png" alt="P-Chess Play Arena" />
    </td>
  </tr>
</table>

---

## What It Does

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>Behavioral Style Cloning (<code>/clone</code>)</h4>
      Builds a probabilistic <strong>OpeningTrie</strong> (16 half-moves indexed by normalized FEN) and a 5-axis <strong>StyleVector</strong> (<code>Aggression</code>, <code>Solidity</code>, <code>Precision</code>, <code>Complexity</code>, <code>Speed</code>) to reproduce how you actually play, including human inaccuracy rates and cadence.
    </td>
    <td width="50%" valign="top">
      <h4>Public Challenges & Directory (<code>/bot/[slug]</code>, <code>/clones</code>)</h4>
      Every Clone gets a public challenge URL with a live persona, server-verified scoreboard, post-match 5D style comparison, annotated <code>.pgn</code> export, and a dynamic <strong>per-bot OpenGraph PNG card</strong> for Discord/LinkedIn/X previews.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Lichess / Chess.com Import & Blunder Trainer (<code>/games</code>)</h4>
      Pulls public games directly via Lichess & Chess.com APIs, parses real move times from PGN <code>[%clk]</code> tags, and automatically converts your worst blunders into interactive tactical puzzles.
    </td>
    <td width="50%" valign="top">
      <h4>Client-Side Stockfish 19 WASM Engine (<code>/play</code> &amp; <code>/clone</code>)</h4>
      Runs <strong>Stockfish 19 Lite single-threaded WASM</strong> (1.8 MB, zero <code>SharedArrayBuffer</code> headers) inside a dedicated browser Web Worker for 10–12 ply Multi-PV evaluations, calibrated to your real Chess.com/Lichess ELO and behavioral DNA with zero GPU server cost.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>Bot-vs-Bot Duel Arena & DNA Export</h4>
      Pit your Clone against legendary presets (Tal, Karpov, Carlsen), community Clones, or imported <code>.json</code> Clone DNA files (Zod-validated), with live move commentary and <code>.pgn</code> duel export.
    </td>
    <td width="50%" valign="top">
      <h4>Guest-First & Security Hardened</h4>
      Instant guest sessions via signed <code>HttpOnly</code> / <code>Secure</code> HMAC-SHA256 cookies, optional <code>scrypt</code> password lock, Zod 4 validation, server-authoritative anti-cheat verification, and 7 OWASP headers.
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser (React 18 + Next.js App Router)"]
    UI["Pages: /play · /games · /clone · /clones · /bot/slug"]
    Worker["Stockfish 19 Lite WASM Worker (1.8 MB, Multi-PV Depth 10-12)"]
    Engine["OpeningTrie (24 plies) + OpeningSetupDNA + Real ELO + StyleVector"]
    UI <--> Worker
    Worker --> Engine
  end

  subgraph Server["Vercel Serverless (Next.js 16.5 Turbopack)"]
    API["API Routes: /session · /games · /bots · /health"]
    Guard["HMAC-SHA256 + scrypt + Zod 4 + Anti-Cheat"]
    OG["Dynamic Per-Bot OpenGraph PNG"]
    API --> Guard
  end

  subgraph Data["Persistence & Chess APIs"]
    Neon["Neon Serverless PostgreSQL (Prisma 5)"]
    Ext["Lichess & Chess.com Public APIs"]
  end

  UI <-->|HTTPS + HttpOnly Cookie| API
  API <-->|Pooled + Direct URL| Neon
  OG -->|Public Bot Profile| Neon
  API -->|PGN + %clk Import| Ext
```

| Layer | Stack | Key Entry Points |
| :--- | :--- | :--- |
| **Frontend & Routing** | Next.js 16.5 (App Router, Turbopack), React 18, TypeScript 5.6, Tailwind CSS | [`src/app/`](src/app/), [`next.config.mjs`](next.config.mjs) |
| **Database & ORM** | Prisma 5, SQLite (local dev), Neon PostgreSQL (production) | [`prisma/schema.prisma`](prisma/schema.prisma), [`prisma/schema.postgres.prisma`](prisma/schema.postgres.prisma) |
| **Chess & Cloning Engine** | Stockfish 19 Lite WASM (Web Worker), `chess.js`, `OpeningTrie`, `OpeningSetupDNA`, `StyleVector` | [`src/lib/stockfish-client.ts`](src/lib/stockfish-client.ts), [`src/lib/clone-engine.ts`](src/lib/clone-engine.ts), [`src/lib/chess-engine.ts`](src/lib/chess-engine.ts) |
| **Security & Validation** | HMAC-SHA256 (`timingSafeEqual`), `scrypt`, Zod 4.6, OWASP headers | [`src/lib/session.ts`](src/lib/session.ts), [`src/lib/validations.ts`](src/lib/validations.ts) |
| **Testing & CI** | Node Test Runner (Unit + API Integration) + Playwright Chromium E2E | [`tests/`](tests/), [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |

---

## Quality, Security & Engineering Trade-offs

<details>
<summary><strong>Automated CI Pipeline & Security Verification (click to expand)</strong></summary>

Every push to `main` runs the full [`.github/workflows/ci.yml`](.github/workflows/ci.yml) pipeline:

- **Dependency Audit**: `npm audit --omit=dev --audit-level=high` (`0` vulnerabilities)
- **Dual Schema Validation**: `npm run prisma:validate` (SQLite + PostgreSQL schemas)
- **Unit & Security Suite**: `npm test` (17 tests across 10 suites: openings, Quiescence horizon-blunder detection, `%clk` parsing, `OpeningTrie` power-law weighting, `OpeningSetupDNA` move-order resilience, LOO fidelity backtest, Stockfish 19 Multi-PV mapping + real PGN ELO + mate-in-1 guard, blunder puzzles, rate-limiter OOM cap, `scrypt` + session fingerprint rotation, annotated PGN export)
- **Static Checks**: `npm run typecheck` (`tsc --noEmit`) + `npm run lint` (ESLint 9 strict React rules)
- **API Integration Suite**: `npm run test:integration` (live Next.js server + isolated DB testing `/api/health`, OWASP headers, auth lifecycle, server-authoritative PGN telemetry, private/public bot toggle, forged checkmate rejection, and per-bot OpenGraph PNG generation)
- **Browser E2E Journey**: `npm run test:e2e` (Playwright Chromium full flow from `/` -> `/play` -> `/games` -> `/clone` -> `/clones` -> `/bot/[slug]` asserting 0 console errors, 0 uncaught page errors, and 0 `5xx` responses)

</details>

<details id="engineering-trade-offs--roadmap">
<summary><strong>Engineering Trade-offs & Known Limitations (click to expand)</strong></summary>

1. **Stockfish 19 WASM Conditioning vs. Fine-Tuned Neural Human Priors (Maia ONNX)**
   - *Why*: Running Stockfish 19 Lite single-threaded WASM (1.8 MB) in the browser yields true 10–12 ply tactical evaluation, real ELO calibration from PGN headers, and `$0` GPU server cost.
   - *Limitation*: Re-weighting Stockfish Multi-PV candidates by `StyleVector` + `BehavioralDna` is tactically strong and respects openings/setups faithfully, whereas subtle human strategic blind spots in quiet midgames can be captured even more accurately by a human-trained neural prior.
   - *v4 Path*: Layer an optional Maia Chess ONNX human move predictor (`onnxruntime-web`) on top of Stockfish 19's tactical sanity filter.
2. **In-Memory Rate Limiter on Serverless**
   - *Why*: [`src/lib/rate-limit.ts`](src/lib/rate-limit.ts) uses an OOM-capped `Map` (`MAX_BUCKETS = 5000`) with zero external dependency.
   - *Limitation*: On multi-instance Vercel serverless isolates, limits are per-instance rather than globally shared.
   - *v2 Path*: Swap storage backend to Upstash Redis before scaling public traffic.
3. **React 18 on Next.js 16**
   - *Limitation*: Pinned to React 18.3 for `react-chessboard@4.7.2` compatibility; migrating to React 19 + `react-chessboard@5` is planned ahead of Next.js 17.

</details>

---

## Run Locally

<details>
<summary><strong>Installation, Environment & Scripts (click to expand)</strong></summary>

### Prerequisites
- **Node.js** `24.x` (see [`.nvmrc`](.nvmrc))

### Quick Start
```bash
git clone https://github.com/hlanbi/P-Chess.git
cd P-Chess
npm install
cp .env.example .env
npx prisma db push
npm run dev
```

Open **[http://localhost:3000](http://localhost:3000)**.

### Scripts
```bash
npm run prisma:validate   # Validate SQLite & PostgreSQL Prisma schemas
npm test                  # Unit & security tests
npm run typecheck         # TypeScript strict check
npm run lint              # ESLint 9 (Next.js + strict React rules)
npm run build             # Production build (SQLite local)
npm run build:postgres    # Production build + schema push (Neon PostgreSQL)
npm run test:integration  # Live API + DB + OWASP headers + OG PNG tests
npm run test:e2e          # Playwright Chromium full-journey E2E test
```

### Deployment
Production deployment uses **Vercel** + **Neon PostgreSQL** with [`vercel.json`](vercel.json) (`buildCommand: "npm run build:postgres"`) and health verification at `GET /api/health`. See [`DEPLOY.md`](DEPLOY.md) for the full checklist.

</details>

---

<div align="center">
  <sub>Built by <a href="https://github.com/hlanbi">Mohamed Amine Essid</a> · Live at <a href="https://pchess-six.vercel.app">pchess-six.vercel.app</a></sub>
</div>
