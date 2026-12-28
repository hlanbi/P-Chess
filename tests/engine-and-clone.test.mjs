import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { detectOpening, normalizeFen } from "../src/lib/openings.ts";
import {
  analyzeMultiPV,
  analyzeSingleMoveTelemetry,
  computeGameSummaryStats,
  resolveMoveComparison,
} from "../src/lib/chess-engine.ts";
import {
  parseAndAnalyzePgn,
  parsePgnFast,
  splitMultiPgn,
} from "../src/lib/pgn-importer.ts";
import {
  buildBotProfileFromGames,
  selectCloneMove,
  selectCloneMoveFromCandidates,
} from "../src/lib/clone-engine.ts";
import { mapStockfishLinesToCandidates } from "../src/lib/stockfish-client.ts";
import {
  computeBotDelayMs,
  formatClockMs,
  getTimeControlPreset,
} from "../src/lib/time-controls.ts";
import {
  extractBlunderPuzzlesFromGames,
  verifyPuzzleAttempt,
} from "../src/lib/blunder-trainer.ts";
import {
  checkRateLimit,
  clearRateLimitBucketsForTest,
  createSafeSlug,
  getClientIp,
  getRateLimitBucketCount,
} from "../src/lib/rate-limit.ts";
import {
  computePasswordFingerprint,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifyPasswordConstantTime,
  verifySessionToken,
} from "../src/lib/session.ts";
import { safeJsonParse } from "../src/lib/security.ts";
import {
  importedCloneDnaSchema,
  updateBotVisibilitySchema,
  updateProfileSchema,
} from "../src/lib/validations.ts";
import {
  buildAnnotatedPgn,
  inspectOpeningTrieAtFen,
} from "../src/lib/pgn-exporter.ts";

describe("1. Openings & FEN Normalization", () => {
  it("normalizes FEN by stripping halfmove and fullmove counters", () => {
    const rawFen =
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";
    assert.equal(
      normalizeFen(rawFen),
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -"
    );
  });

  it("detects Italian Game and Sicilian Najdorf openings accurately", () => {
    const italian = detectOpening(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]);
    assert.equal(italian.eco, "C50");
    assert.match(italian.name, /Italienne/i);

    const najdorf = detectOpening([
      "e4",
      "c5",
      "Nf3",
      "d6",
      "d4",
      "cxd4",
      "Nxd4",
      "Nf6",
      "Nc3",
      "a6",
    ]);
    assert.equal(najdorf.eco, "B90");
    assert.match(najdorf.name, /Najdorf/i);
  });
});

describe("2. Chess Engine Telemetry & Move Comparison", () => {
  it("evaluates Multi-PV candidates and records bestMoveSan on MoveTelemetry", () => {
    const startFen = new Chess().fen();
    const candidates = analyzeMultiPV(startFen, 1, 5);
    assert.ok(candidates.length >= 3);
    assert.equal(candidates[0].cpLoss, 0);

    const moveTelemetry = analyzeSingleMoveTelemetry(
      startFen,
      "e4",
      1800,
      1,
      1
    );
    assert.ok(moveTelemetry);
    assert.equal(moveTelemetry.san, "e4");
    assert.ok(moveTelemetry.bestMoveSan);
    assert.ok(moveTelemetry.bestMoveUci);

    const comparison = resolveMoveComparison(moveTelemetry);
    assert.ok(comparison);
    assert.equal(comparison.playedFrom, "e2");
    assert.equal(comparison.playedTo, "e4");
  });

  it("avoids tactical horizon blunders via recursive Quiescence Search (defended pawn trap)", () => {
    // White Queen on h5 can capture pawn on e5, which is defended by Knight on c6
    const trapFen =
      "r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3";
    const candidates = analyzeMultiPV(trapFen, 1, 10);
    assert.ok(candidates.length >= 5);
    assert.notEqual(candidates[0].san, "Qxe5+");

    const blunderTelemetry = analyzeSingleMoveTelemetry(
      trapFen,
      "Qxe5+",
      1200,
      5,
      1
    );
    assert.ok(blunderTelemetry, "Qxe5+ telemetry should be computed");
    // Quiescence must see Nxe5 recapture -> huge centipawn loss & blunder classification
    assert.equal(blunderTelemetry.classification, "blunder");
    assert.ok(
      blunderTelemetry.cpLoss >= 500,
      `Expected Qxe5+ cpLoss >= 500 after Nxe5 recapture, got ${blunderTelemetry.cpLoss}`
    );
  });
});

describe("3. PGN Importer & %clk Clock Extraction", () => {
  it("splits multi-game PGNs and extracts real thinking time from [%clk] comments", () => {
    const pgnWithClocks = `[Event "Rated Blitz game"]
[Site "https://lichess.org/abcd1234"]
[White "TestPlayer"]
[Black "Opponent"]
[Result "1-0"]
[WhiteElo "1820"]
[BlackElo "1790"]

1. e4 { [%clk 0:03:00] } 1... e5 { [%clk 0:03:00] } 2. Nf3 { [%clk 0:02:57] } 2... Nc6 { [%clk 0:02:55] } 3. Bc4 { [%clk 0:02:51] } 3... Bc5 { [%clk 0:02:49] } 1-0`;

    const chunks = splitMultiPgn(pgnWithClocks, 5);
    assert.equal(chunks.length, 1);

    const parsed = parseAndAnalyzePgn(chunks[0], "w", "TestPlayer");
    assert.ok(parsed);
    assert.equal(parsed.playerColor, "w");
    assert.equal(parsed.playerElo, 1820);
    assert.equal(parsed.moveMetrics.length, 6);
    // Move 2 by White (ply 3: 2. Nf3) went from 03:00 to 02:57 = 3000ms
    assert.equal(parsed.moveMetrics[2].timeSpentMs, 3000);
    // Move 3 by White (ply 5: 3. Bc4) went from 02:57 to 02:51 = 6000ms
    assert.equal(parsed.moveMetrics[4].timeSpentMs, 6000);
  });
});

describe("4. Style Cloning Engine (OpeningTrie + 5D StyleVector + Move Selection)", () => {
  it("reproduces the player's exact opening moves via OpeningTrie and differentiates style", () => {
    const pgn1 =
      "1. e4 e5 2. f4 exf4 3. Nf3 g5 4. Bc4 g4 5. O-O gxf3 6. Qxf3 Qf6 1-0";
    const pgn2 =
      "1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 d6 5. Nf3 Bg4 6. d4 Nc6 1-0";

    const parsed1 = parseAndAnalyzePgn(pgn1, "w", undefined, 1500);
    const parsed2 = parseAndAnalyzePgn(pgn2, "w", undefined, 1400);
    assert.ok(parsed1 && parsed2);

    const gamesInput = [parsed1, parsed2].map((p) => {
      const c = new Chess();
      c.loadPgn(p.pgn);
      const movesSan = c.history();
      return {
        pgn: p.pgn,
        playerColor: p.playerColor,
        result: p.result,
        openingName: detectOpening(movesSan).name,
        moveMetrics: p.moveMetrics,
        summaryStats: computeGameSummaryStats(
          p.moveMetrics,
          p.playerColor,
          movesSan
        ),
      };
    });

    const profile = buildBotProfileFromGames(gamesInput, "AttaquantTest");
    assert.equal(profile.gamesAnalyzed, 2);
    assert.ok(profile.styleVector.aggression >= 55);

    // At ply 1 (initial board), the player played 1. e4 in 100% of games
    const startFen = new Chess().fen();
    const move1 = selectCloneMove(
      startFen,
      profile.styleVector,
      profile.openingBook,
      profile.personaConfig,
      1
    );
    assert.ok(move1);
    assert.equal(move1.san, "e4");
    assert.equal(move1.source, "opening_book");
    assert.equal(move1.bookFrequencyPct, 100);

    // After 1. e4 e5, at ply 3, the player played 2. f4 (King's Gambit) in 100% of games
    const afterE4E5 = new Chess();
    afterE4E5.move("e4");
    afterE4E5.move("e5");
    const move2 = selectCloneMove(
      afterE4E5.fen(),
      profile.styleVector,
      profile.openingBook,
      profile.personaConfig,
      3
    );
    assert.ok(move2);
    assert.equal(move2.san, "f4");
    assert.equal(move2.source, "opening_book");
  });
});

describe("5. Real Chess Clock & Time Controls", () => {
  it("formats MM:SS and sub-10s tenths accurately and scales bot cadence", () => {
    const blitz32 = getTimeControlPreset("blitz_3_2");
    assert.equal(blitz32.initialMs, 180_000);
    assert.equal(blitz32.incrementMs, 2_000);

    assert.equal(formatClockMs(180_000), "03:00");
    assert.equal(formatClockMs(65_000), "01:05");
    assert.equal(formatClockMs(8_420), "0:08.4");

    const fastDelay = computeBotDelayMs(90, 14, 120_000);
    const slowDelay = computeBotDelayMs(25, 14, 120_000);
    assert.ok(fastDelay < slowDelay);
  });
});

describe("6. Personal Blunder Trainer (Puzzle Extraction & Attempt Verification)", () => {
  it("extracts blunder puzzles from games and verifies correct vs repeated blunder moves", () => {
    // Fool's mate blunder by White (1. f3 e5 2. g4?? Qh4#)
    const blunderPgn = "1. f3 e5 2. g4 Qh4# 0-1";
    const parsed = parseAndAnalyzePgn(blunderPgn, "w", undefined, 1000);
    assert.ok(parsed);

    const puzzles = extractBlunderPuzzlesFromGames([
      {
        id: "game-blunder-1",
        openingName: "Début Barnes",
        playerColor: "w",
        moveMetrics: parsed.moveMetrics,
      },
    ]);

    assert.ok(puzzles.length >= 1);
    const topPuzzle = puzzles.find((p) => p.playedSan === "g4") ?? puzzles[0];
    assert.ok(topPuzzle);

    // Repeating the historical blunder move returns repeatedHistoricalBlunder: true
    const repeatAttempt = verifyPuzzleAttempt(
      topPuzzle,
      topPuzzle.playedFrom,
      topPuzzle.playedTo
    );
    assert.equal(repeatAttempt.validMove, true);
    assert.equal(repeatAttempt.correct, false);
    assert.equal(repeatAttempt.repeatedHistoricalBlunder, true);

    // Playing the engine best move returns correct: true
    const bestAttempt = verifyPuzzleAttempt(
      topPuzzle,
      topPuzzle.bestFrom,
      topPuzzle.bestTo
    );
    assert.equal(bestAttempt.validMove, true);
    assert.equal(bestAttempt.correct, true);
    assert.equal(bestAttempt.repeatedHistoricalBlunder, false);
  });
});

describe("7. Security Hardening (Rate Limiter Cap, Session Fingerprint & Validation)", () => {
  it("enforces rate limits and caps bucket count at 5000 to prevent OOM", () => {
    clearRateLimitBucketsForTest();
    const first = checkRateLimit("test_ip_1", 2, 60_000);
    const second = checkRateLimit("test_ip_1", 2, 60_000);
    const third = checkRateLimit("test_ip_1", 2, 60_000);
    assert.equal(first.allowed, true);
    assert.equal(second.allowed, true);
    assert.equal(third.allowed, false);

    // Flood with 5100 distinct keys and verify cap at 5000
    for (let i = 0; i < 5100; i++) {
      checkRateLimit(`flood_key_${i}`, 5, 60_000);
    }
    assert.ok(getRateLimitBucketCount() <= 5000);
    clearRateLimitBucketsForTest();
  });

  it("hashes passwords with scrypt and rotates session password fingerprint on password change", () => {
    const hash1 = hashPassword("StrongPass123!");
    const hash2 = hashPassword("NewStrongPass456!");
    assert.equal(verifyPassword("StrongPass123!", hash1), true);
    assert.equal(verifyPassword("WrongPass", hash1), false);
    assert.equal(verifyPasswordConstantTime("StrongPass123!", hash1), true);
    assert.equal(verifyPasswordConstantTime("WrongPass", hash1), false);
    assert.equal(verifyPasswordConstantTime("AnyPass", null), false);

    // Authoritative Vercel header must override spoofable x-forwarded-for
    const fakeReq = {
      headers: new Headers({
        "x-forwarded-for": "1.2.3.4, 5.6.7.8",
        "x-vercel-forwarded-for": "203.0.113.42",
      }),
    };
    assert.equal(getClientIp(fakeReq), "203.0.113.42");

    // safeJsonParse prevents malformed DB JSON from throwing 500
    assert.deepEqual(safeJsonParse("{bad-json", { fallback: true }), {
      fallback: true,
    });
    assert.deepEqual(safeJsonParse('{"ok":1}', {}), { ok: 1 });

    const token1 = signSessionToken("user_abc", hash1);
    const payload1 = verifySessionToken(token1);
    assert.ok(payload1);
    assert.equal(payload1.uid, "user_abc");
    assert.equal(payload1.pwdSig, computePasswordFingerprint(hash1));
    assert.notEqual(payload1.pwdSig, computePasswordFingerprint(hash2));
  });

  it("validates profile update and bot visibility schemas and generates safe slugs", () => {
    const slug = createSafeSlug("Éléonore Dupond!");
    assert.match(slug, /^eleonore-dupond-[0-9a-f]{8}$/);

    const validVis = updateBotVisibilitySchema.safeParse({ isPublic: false });
    assert.equal(validVis.success, true);

    const invalidUser = updateProfileSchema.safeParse({
      displayName: "A",
      username: "bad space",
    });
    assert.equal(invalidUser.success, false);

    const validDna = importedCloneDnaSchema.safeParse({
      schemaVersion: "1.0.0",
      botName: "Clone de Test",
      slug: "clone-test-1234",
      estimatedElo: 1450,
      styleVector: {
        aggression: 70,
        solidity: 65,
        precision: 78,
        complexity: 60,
        speed: 82,
      },
      personaConfig: {
        archetypeId: "tactical_sniper",
        archetypeTitle: "Le Sniper Tactique",
        archetypeSubtitle: "Style offensif précis",
        bio: "Clone calibré pour le test unitaire.",
        quotes: {},
      },
      openingBook: {
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -": { e4: 5 },
      },
    });
    assert.equal(validDna.success, true);

    const invalidDna = importedCloneDnaSchema.safeParse({
      botName: "X",
      estimatedElo: 99999,
    });
    assert.equal(invalidDna.success, false);
  });
});

describe("8. Annotated PGN Exporter & OpeningTrie Position Inspector", () => {
  it("exports PGN with [%eval] and tactical glyphs and inspects OpeningTrie frequencies", () => {
    const pgn = "1. f3 e5 2. g4 Qh4# 0-1";
    const parsed = parseAndAnalyzePgn(pgn, "w", "JoueurTest", 1200);
    assert.ok(parsed);

    const annotated = buildAnnotatedPgn({
      pgn: parsed.pgn,
      openingName: "Début Barnes",
      playerColor: "w",
      result: "0-1",
      playerName: "JoueurTest",
      moveMetrics: parsed.moveMetrics,
    });

    assert.match(annotated, /\[Opening "Début Barnes"\]/);
    assert.match(annotated, /\[%eval /);
    assert.match(annotated, /g4(\?\?|\?|\?!)/);

    const startFen = new Chess().fen();
    const trie = {
      [normalizeFen(startFen)]: { e4: 3, d4: 1 },
    };
    const summary = inspectOpeningTrieAtFen(trie, startFen);
    assert.equal(summary.totalOccurrences, 4);
    assert.equal(summary.moves[0].san, "e4");
    assert.equal(summary.moves[0].frequencyPct, 75);
    assert.equal(summary.moves[1].san, "d4");
    assert.equal(summary.moves[1].frequencyPct, 25);
  });
});

describe("9. Clone Engine v2 (OpeningSetupDNA, Power-Law Book, Uniform Multi-PV & LOO Backtest)", () => {
  it("avoids board-order bias on opening quiet moves in uniform-depth analyzeMultiPV", () => {
    const startFen = new Chess().fen();
    const candidates = analyzeMultiPV(startFen, 2, 8);
    assert.ok(candidates.length >= 5);
    const topSan = candidates[0].san;
    assert.ok(
      !["a3", "a4", "b4", "h3", "h4", "Na3", "Nh3"].includes(topSan),
      `Expected principled opening move, got biased rim move: ${topSan}`
    );
  });

  it("reproduces a player's London System setup via OpeningSetupDNA even after an unseen opponent deviation", () => {
    const londonGames = [
      "1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nf3 Bd6 5. Bg3 O-O 6. c3 c5 7. Nbd2 Nc6 8. Bd3 b6 9. O-O Bb7 1-0",
      "1. d4 Nf6 2. Bf4 d5 3. e3 c5 4. c3 Nc6 5. Nd2 e6 6. Ngf3 Bd6 7. Bg3 O-O 8. Bd3 b6 9. O-O Bb7 1-0",
      "1. d4 d5 2. Bf4 c5 3. e3 Nc6 4. c3 Nf6 5. Nd2 e6 6. Ngf3 Bd6 7. Bg3 O-O 8. Bd3 Qe7 9. O-O e5 1-0",
      "1. d4 Nf6 2. Bf4 e6 3. e3 d5 4. Nf3 Bd6 5. Bg3 O-O 6. Bd3 c5 7. c3 Nc6 8. Nbd2 b6 9. O-O Bb7 1-0",
      "1. d4 d5 2. Bf4 Bf5 3. e3 e6 4. c3 Nf6 5. Nf3 Bd6 6. Bg3 O-O 7. Bd3 c5 8. Nbd2 Nc6 9. O-O h6 1-0",
      "1. d4 Nf6 2. Bf4 g6 3. e3 Bg7 4. Nf3 O-O 5. c3 d6 6. Nbd2 Nbd7 7. Bd3 Re8 8. O-O e5 1-0",
    ];

    const startMs = Date.now();
    const gamesInput = londonGames.map((pgn) => {
      const parsed = parsePgnFast(pgn, "w", undefined, 2800);
      assert.ok(parsed && parsed.summaryStats);
      return {
        pgn: parsed.pgn,
        playerColor: parsed.playerColor,
        result: parsed.result,
        openingName: parsed.summaryStats.openingName,
        moveMetrics: [],
        summaryStats: parsed.summaryStats,
      };
    });
    const elapsedMs = Date.now() - startMs;
    assert.ok(elapsedMs < 500, `parsePgnFast took too long: ${elapsedMs}ms`);

    const profile = buildBotProfileFromGames(gamesInput, "LondonMaster");
    const dna = profile.styleVector.behavioralDna;
    assert.ok(dna, "Expected Clone Engine v2 behavioralDna");
    assert.equal(dna.whiteGamesCount, 6);
    assert.equal(dna.blackGamesCount, 0);
    assert.equal(dna.kingsideCastlePct, 100);
    assert.equal(dna.whiteFirstMoves[0].san, "d4");
    assert.equal(dna.whiteFirstMoves[0].pct, 100);
    assert.ok(dna.openingSetup.w.Bf4 >= 0.99);
    assert.ok(
      dna.openingFidelityPct >= 65,
      `Expected high LOO opening fidelity on consistent London repertoire, got ${dna.openingFidelityPct}%`
    );

    // Unseen opponent response 1...Nc6 (never appeared in any of the 6 games!)
    const deviated = new Chess();
    deviated.move("d4");
    deviated.move("Nc6");

    const decision = selectCloneMove(
      deviated.fen(),
      profile.styleVector,
      profile.openingBook,
      profile.personaConfig,
      3
    );
    assert.ok(decision);
    assert.equal(decision.source, "opening_setup");
    assert.ok(
      ["Bf4", "Nf3", "e3", "c3"].includes(decision.san),
      `Expected London setup move after unseen 1...Nc6, got ${decision.san}`
    );
  });

  it("strongly favors main OpeningTrie lines over 1-off sidelines via power-law weighting", () => {
    const startFen = new Chess().fen();
    const trie = {
      [normalizeFen(startFen)]: { e4: 10, b3: 1 },
    };
    const dummyStyle = {
      aggression: 60,
      solidity: 60,
      precision: 75,
      complexity: 60,
      speed: 70,
      acpl: 30,
      blunderRate: 0.04,
      inaccuracyRate: 0.1,
      bestPhase: "opening",
    };
    const dummyPersona = {
      archetypeId: "tactical_sniper",
      archetypeTitle: "Le Sniper Tactique",
      archetypeSubtitle: "Test",
      badgeColor: "emerald",
      bio: "Test",
      traits: [],
      favoriteOpenings: [],
      quotes: {
        greeting: ["Hi"],
        inBook: ["In book"],
        aggressiveMove: ["Attack"],
        solidMove: ["Solid"],
        capture: ["Capture"],
        check: ["Check"],
        blunderPlayed: ["Oops"],
        opponentBlunder: ["Punish"],
        victory: ["GG"],
        defeat: ["WP"],
      },
    };

    let e4Count = 0;
    const trials = 60;
    for (let i = 0; i < trials; i++) {
      const d = selectCloneMove(startFen, dummyStyle, trie, dummyPersona, 1);
      if (d?.san === "e4") e4Count++;
    }
    // With cnt^2 weighting (100 vs 1), e4 should win ~99% of trials (strictly > 90%)
    assert.ok(
      e4Count >= 54,
      `Expected main line e4 to dominate (>90%), got ${e4Count}/${trials}`
    );
  });
});

describe("10. Clone Engine v3 (Stockfish 19 Multi-PV Mapping, Real PGN ELO & Mate Guard)", () => {
  it("extracts real median ELO from Chess.com/Lichess PGN headers", () => {
    const pgns = [
      `[White "Amine"]\n[Black "Opp1"]\n[WhiteElo "1740"]\n[BlackElo "1720"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 1-0`,
      `[White "Opp2"]\n[Black "Amine"]\n[WhiteElo "1790"]\n[BlackElo "1780"]\n[Result "0-1"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 0-1`,
      `[White "Amine"]\n[Black "Opp3"]\n[WhiteElo "1760"]\n[BlackElo "1755"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 Nf6 4. O-O Nxe4 1-0`,
    ];

    const games = pgns.map((raw) => {
      const parsed = parsePgnFast(raw, "w", "Amine");
      assert.ok(parsed && parsed.summaryStats);
      return {
        pgn: parsed.pgn,
        playerColor: parsed.playerColor,
        result: parsed.result,
        openingName: parsed.summaryStats.openingName,
        moveMetrics: [],
        summaryStats: parsed.summaryStats,
      };
    });

    const profile = buildBotProfileFromGames(games, "Amine");
    assert.equal(profile.styleVector.behavioralDna?.measuredElo, 1760);
    assert.equal(profile.estimatedElo, 1760);
  });

  it("maps Stockfish 19 UCI Multi-PV lines to tagged candidates and never misses mate-in-1", () => {
    // Scholar's mate in 1 position: White to move, Qxf7#
    const fen = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";
    const candidates = mapStockfishLinesToCandidates(fen, [
      { uci: "h5f7", evalActiveCp: 9475 },
      { uci: "g1f3", evalActiveCp: 40 },
      { uci: "b1c3", evalActiveCp: 25 },
    ]);

    assert.equal(candidates.length, 3);
    assert.equal(candidates[0].san, "Qxf7#");
    assert.equal(candidates[0].cpLoss, 0);
    assert.equal(candidates[0].isCheck, true);
    assert.ok(candidates[1].cpLoss > 9000);

    const dummyStyle = {
      aggression: 40,
      solidity: 75,
      precision: 70,
      complexity: 45,
      speed: 65,
      acpl: 35,
      blunderRate: 0.08,
      inaccuracyRate: 0.15,
      bestPhase: "middlegame",
    };
    const dummyPersona = {
      archetypeId: "granite_fortress",
      archetypeTitle: "La Forteresse de Granit",
      archetypeSubtitle: "Solid",
      badgeColor: "sky",
      bio: "Test",
      traits: [],
      favoriteOpenings: [],
      quotes: {
        greeting: ["Hi"],
        inBook: ["Book"],
        aggressiveMove: ["Attack"],
        solidMove: ["Solid"],
        capture: ["Capture"],
        check: ["Checkmate!"],
        blunderPlayed: ["Oops"],
        opponentBlunder: ["Punish"],
        victory: ["GG"],
        defeat: ["WP"],
      },
    };

    const decision = selectCloneMoveFromCandidates(
      fen,
      candidates,
      dummyStyle,
      dummyPersona,
      7,
      1400,
      "stockfish19"
    );
    assert.ok(decision);
    assert.equal(decision.san, "Qxf7#");
    assert.equal(decision.engine, "stockfish19");
  });
});
