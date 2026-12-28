import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";

const ROOT_DIR = process.cwd();
const TEST_DB_NAME = `integration-test-${process.pid}.db`;
const TEST_DB_PATH = path.join(ROOT_DIR, "prisma", TEST_DB_NAME);
const TEST_DB_URL = `file:./${TEST_DB_NAME}`;
const TEST_SESSION_SECRET =
  "integration-test-secret-0123456789abcdef0123456789abcdef";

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
      // Server not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

function extractSessionCookie(res) {
  const raw = res.headers.get("set-cookie");
  if (!raw) return null;
  const match = raw.match(/pchess_session=([^;]+)/);
  return match ? `pchess_session=${match[1]}` : null;
}

describe("P-Chess API Integration & Security Suite", () => {
  let serverProc = null;
  let baseUrl = "";
  let sessionCookie = "";
  let createdBotSlug = "";

  before(async () => {
    // 1. Push schema to isolated SQLite test database
    execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        DATABASE_URL: TEST_DB_URL,
      },
      stdio: "pipe",
    });

    // 2. Start production Next.js server on an ephemeral port
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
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
  });

  after(async () => {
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

  it("exposes OWASP security headers and healthy database via GET /api/health", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.database, "up");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.ok(res.headers.get("content-security-policy"));
    assert.ok(res.headers.get("strict-transport-security"));
    assert.ok(res.headers.get("referrer-policy"));
    assert.ok(res.headers.get("permissions-policy"));
  });

  it("auto-creates a guest session with HttpOnly SameSite=Lax cookie and supports account lock & login", async () => {
    const res = await fetch(`${baseUrl}/api/session`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control") || "", /no-store/i);

    const rawSetCookie = res.headers.get("set-cookie") || "";
    assert.match(rawSetCookie, /HttpOnly/i);
    assert.match(rawSetCookie, /SameSite=lax/i);

    const cookie = extractSessionCookie(res);
    assert.ok(cookie, "Expected pchess_session cookie");
    sessionCookie = cookie;

    const data = await res.json();
    assert.equal(data.user.isGuest, true);

    // Lock guest profile with username + password
    const patchRes = await fetch(`${baseUrl}/api/session`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        displayName: "IntegrationTester",
        username: "int_tester_01",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(patchRes.status, 200);
    const updatedCookie = extractSessionCookie(patchRes);
    if (updatedCookie) sessionCookie = updatedCookie;
    const patchData = await patchRes.json();
    assert.equal(patchData.user.isGuest, false);
    assert.equal(patchData.user.username, "int_tester_01");

    // Logout via DELETE /api/session
    const delRes = await fetch(`${baseUrl}/api/session`, {
      method: "DELETE",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(delRes.status, 200);

    // Reject wrong password on POST /api/session
    const badLogin = await fetch(`${baseUrl}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        username: "int_tester_01",
        password: "WrongPassword999!",
      }),
    });
    assert.equal(badLogin.status, 401);

    // Accept valid password on POST /api/session
    const okLogin = await fetch(`${baseUrl}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        username: "int_tester_01",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(okLogin.status, 200);
    const reloggedCookie = extractSessionCookie(okLogin);
    assert.ok(reloggedCookie);
    sessionCookie = reloggedCookie;
  });

  it("rejects invalid PGN and computes server-authoritative telemetry on POST /api/games", async () => {
    const badRes = await fetch(`${baseUrl}/api/games`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        pgn: "1. Z9 Qz8 invalid-moves",
        playerColor: "w",
        result: "1-0",
      }),
    });
    assert.equal(badRes.status, 400);

    const goodPgn =
      "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 1-0";
    const okRes = await fetch(`${baseUrl}/api/games`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        pgn: goodPgn,
        playerColor: "w",
        result: "1-0",
        source: "pgn_import",
      }),
    });
    assert.equal(okRes.status, 200);
    const created = await okRes.json();
    assert.ok(created.game.id);
    assert.equal(created.game.movesCount, 6);
    assert.match(created.game.openingName, /Italienne/i);
  });

  it("generates Clone profile, enforces private/public toggle, and validates challenge outcomes", async () => {
    const botRes = await fetch(`${baseUrl}/api/bots`, {
      method: "POST",
      headers: { Cookie: sessionCookie },
    });
    assert.equal(botRes.status, 200);
    const botData = await botRes.json();
    assert.ok(botData.bot.slug);
    createdBotSlug = botData.bot.slug;

    // Public gallery includes the newly created bot
    const galleryRes = await fetch(`${baseUrl}/api/bots?public=true`);
    assert.equal(galleryRes.status, 200);
    const galleryData = await galleryRes.json();
    assert.ok(
      galleryData.publicBots.some((b) => b.slug === createdBotSlug),
      "Created bot should appear in public gallery"
    );

    // Toggle bot to private -> public endpoint must return 404
    const hideRes = await fetch(`${baseUrl}/api/bots`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ isPublic: false }),
    });
    assert.equal(hideRes.status, 200);

    const hiddenFetch = await fetch(
      `${baseUrl}/api/bots/${encodeURIComponent(createdBotSlug)}`
    );
    assert.equal(hiddenFetch.status, 404);

    // Restore public visibility -> public endpoint returns 200
    const showRes = await fetch(`${baseUrl}/api/bots`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ isPublic: true }),
    });
    assert.equal(showRes.status, 200);

    const publicFetch = await fetch(
      `${baseUrl}/api/bots/${encodeURIComponent(createdBotSlug)}`
    );
    assert.equal(publicFetch.status, 200);

    // Forged challenge result on checkmate PGN must be rejected (400)
    const foolsMatePgn = "1. f3 e5 2. g4 Qh4# 0-1";
    const forgedChallenge = await fetch(
      `${baseUrl}/api/bots/${encodeURIComponent(createdBotSlug)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengerName: "CheaterFriend",
          challengerColor: "w",
          result: "win",
          pgn: foolsMatePgn,
        }),
      }
    );
    assert.equal(forgedChallenge.status, 400);

    // Legitimate challenge result (White mated -> loss) succeeds (201)
    const validChallenge = await fetch(
      `${baseUrl}/api/bots/${encodeURIComponent(createdBotSlug)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengerName: "HonestFriend",
          challengerColor: "w",
          result: "loss",
          pgn: foolsMatePgn,
        }),
      }
    );
    assert.equal(validChallenge.status, 200);
    const challengeData = await validChallenge.json();
    assert.equal(challengeData.challenge.challengerName, "HonestFriend");
    assert.equal(challengeData.challenge.result, "loss");

    // Enriched public directory API reflects challenge win rate & /clones page renders 200
    const updatedGalleryRes = await fetch(`${baseUrl}/api/bots?public=true`);
    assert.equal(updatedGalleryRes.status, 200);
    const updatedGallery = await updatedGalleryRes.json();
    const listed = updatedGallery.publicBots.find(
      (b) => b.slug === createdBotSlug
    );
    assert.ok(listed);
    assert.equal(listed.stats.totalChallenges, 1);
    assert.equal(listed.stats.botWins, 1);
    assert.equal(listed.stats.botWinRatePct, 100);

    const clonesPageRes = await fetch(`${baseUrl}/clones`);
    assert.equal(clonesPageRes.status, 200);

    // Dynamic metadata & per-bot OpenGraph PNG card for /bot/[slug]
    const botHtmlRes = await fetch(
      `${baseUrl}/bot/${encodeURIComponent(createdBotSlug)}`
    );
    assert.equal(botHtmlRes.status, 200);
    const botHtml = await botHtmlRes.text();
    assert.match(botHtml, /IntegrationTester/i);

    // Cross-site CSRF attempts on mutating endpoints must be blocked (403)
    const csrfOriginRes = await fetch(`${baseUrl}/api/games?all=true`, {
      method: "DELETE",
      headers: {
        Cookie: sessionCookie,
        Origin: "https://evil.example",
      },
    });
    assert.equal(csrfOriginRes.status, 403);

    const csrfFetchSiteRes = await fetch(`${baseUrl}/api/bots`, {
      method: "POST",
      headers: {
        Cookie: sessionCookie,
        "Sec-Fetch-Site": "cross-site",
      },
    });
    assert.equal(csrfFetchSiteRes.status, 403);

    const ogImgRes = await fetch(
      `${baseUrl}/bot/${encodeURIComponent(createdBotSlug)}/opengraph-image`
    );
    assert.equal(ogImgRes.status, 200);
    assert.match(ogImgRes.headers.get("content-type") || "", /image\/png/);
  });
});
