import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { chromium } from "playwright";

const ROOT_DIR = process.cwd();
const TEST_DB_NAME = `e2e-test-${process.pid}.db`;
const TEST_DB_PATH = path.join(ROOT_DIR, "prisma", TEST_DB_NAME);
const TEST_DB_URL = `file:./${TEST_DB_NAME}`;
const TEST_SESSION_SECRET =
  "e2e-test-session-secret-0123456789abcdef0123456789abcdef";

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      server.close(() => {
        if (addr && typeof addr === "object") {
          resolve(addr.port);
        } else {
          reject(new Error("Could not allocate free port"));
        }
      });
    });
  });
}

async function waitForServer(url, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.status === 200) return;
    } catch {
      // Wait for Next.js startup
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

describe("P-Chess Full Browser E2E Journey (Playwright Chromium)", () => {
  let serverProc = null;
  let browser = null;
  let baseUrl = "";

  before(async () => {
    execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        DATABASE_URL: TEST_DB_URL,
      },
      stdio: "pipe",
    });

    const port = await getFreePort();
    // Use localhost so Chromium treats http://localhost as a Secure Context for Secure cookies
    baseUrl = `http://localhost:${port}`;
    const nextBin = path.join(ROOT_DIR, "node_modules", ".bin", "next");

    serverProc = spawn(nextBin, ["start", "-H", "127.0.0.1", "-p", String(port)], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_URL: TEST_DB_URL,
        SESSION_SECRET: TEST_SESSION_SECRET,
        NEXT_PUBLIC_APP_URL: baseUrl,
      },
      stdio: "pipe",
    });

    await waitForServer(baseUrl);
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    if (browser) {
      await browser.close();
    }
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 400));
      if (!serverProc.killed) {
        serverProc.kill("SIGKILL");
      }
    }
    for (const suffix of ["", "-journal", "-wal", "-shm"]) {
      const target = `${TEST_DB_PATH}${suffix}`;
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
  });

  it("completes end-to-end journey: / -> /play (Web Worker move) -> /games (1-click pack) -> /clone (build + Bot duel) -> /clones -> /bot/[slug] with zero console/server errors", async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();

    const pageErrors = [];
    const consoleErrors = [];
    const serverErrors = [];
    let stockfishWasmLoaded = false;

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
      if (
        res.url().includes("stockfish-19-lite-single.wasm") &&
        res.status() === 200
      ) {
        stockfishWasmLoaded = true;
      }
    });

    // 1. Home page & guest session initialization (English default) + EN/FR switcher check
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await page.getByText(/P-CHESS/i).first().waitFor({ timeout: 10_000 });
    await page.getByText(/Player #/i).first().waitFor({ timeout: 10_000 });
    await page.getByRole("link", { name: /^AI Arena$/i }).first().waitFor({ timeout: 10_000 });

    // Toggle to French and verify live translation, then switch back to English
    await page.getByRole("button", { name: /^FR$/ }).click();
    await page.getByRole("link", { name: /^Arène IA$/i }).first().waitFor({ timeout: 5_000 });
    await page.getByRole("button", { name: /^EN$/ }).click();
    await page.getByRole("link", { name: /^AI Arena$/i }).first().waitFor({ timeout: 5_000 });

    // 2. Play Arena: play 1. e4 via click-to-move and verify Web Worker AI replies
    await page.goto(`${baseUrl}/play`, { waitUntil: "networkidle" });
    await page.locator('[data-square="e2"]').waitFor({ timeout: 10_000 });
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await page.getByText(/1\.\s*e4/).first().waitFor({ timeout: 10_000 });
    // Wait for AI reply (1. e4 <blackMove>) in move list
    await page.waitForFunction(
      () => {
        const text = document.body.innerText;
        return /1\.\s*e4\s+[a-zA-Z0-9+-]+/.test(text);
      },
      { timeout: 25_000 }
    );

    // 3. Games & Import: inject 3-game preset pack in 1 click
    await page.goto(`${baseUrl}/games`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Style Packs/i }).click();
    await page.getByRole("button", { name: /Inject these 3 games/i }).first().click();
    await page.getByText(/3 games from/i).first().waitFor({ timeout: 60_000 });

    // 4. Clone Lab: generate AI Clone, verify Radar + OpeningTrie + Duel Arena +1 Move
    await page.goto(`${baseUrl}/clone`, { waitUntil: "networkidle" });
    const generateBtn = page.getByRole("button", {
      name: /Generate my AI Clone/i,
    }).first();
    await generateBtn.waitFor({ timeout: 10_000 });
    await generateBtn.click();

    await page.getByText(/Estimated Strength/i).waitFor({ timeout: 15_000 });
    await page.getByRole("button", { name: /Export DNA \(\.json\)/i }).waitFor({
      timeout: 10_000,
    });

    // Switch to Duel Arena tab and run +1 Move via Web Worker
    const duelTabBtn = page.getByRole("button", { name: /Clone Duel/i });
    if (await duelTabBtn.isVisible()) {
      await duelTabBtn.click();
    }
    const stepDuelBtn = page.getByRole("button", { name: /\+1 Move/i });
    await stepDuelBtn.waitFor({ timeout: 10_000 });
    await stepDuelBtn.click();
    await page.getByText(/1\.\s*[a-zA-Z0-9+-]+/).first().waitFor({ timeout: 10_000 });

    // 5. Public Clones Directory (/clones) -> verify our clone is listed and click "Challenge this Clone"
    await page.goto(`${baseUrl}/clones`, { waitUntil: "networkidle" });
    const challengeLink = page.getByRole("link", { name: /Challenge this Clone/i }).first();
    await challengeLink.waitFor({ timeout: 10_000 });
    await challengeLink.click();

    // 6. Public Challenge Page (/bot/[slug]) -> verify interactive board & Clone response
    await page.waitForURL(/\/bot\/.+/, { timeout: 10_000 });
    await page.getByText(/Official Challenge/i).waitFor({ timeout: 10_000 });
    await page.locator('[data-square="e2"]').waitFor({ timeout: 10_000 });
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await page.waitForFunction(
      () => /Moves played\s*:\s*1/.test(document.body.innerText),
      { timeout: 10_000 }
    );

    await context.close();

    assert.equal(
      stockfishWasmLoaded,
      true,
      "Expected Stockfish 19 Lite WASM binary to load cleanly in Chromium"
    );
    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join("; ")}`);
    assert.deepEqual(serverErrors, [], `Unexpected 5xx responses: ${serverErrors.join("; ")}`);
  });
});
