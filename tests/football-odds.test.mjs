import test from "node:test";
import assert from "node:assert/strict";
import { parseConsensusFootballOdds } from "../lib/football-odds.ts";

test("parses consensus 1X2, BTTS and Draw No Bet from one all-markets response", () => {
  const payload = {
    results: [
      { market: "1x2", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: "2.15", updated_at: "2026-12-29T10:00:00Z" },
      { market: "1x2", outcome: "DRAW", bookmaker_slug: "consensus", decimal_odds: 3.2, updated_at: "2026-12-29T10:00:00Z" },
      { market: "1x2", outcome: "AWAY", bookmaker_slug: "consensus", decimal_odds: 3.4, updated_at: "2026-12-29T10:00:00Z" },
      { market: "btts", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 1.85, updated_at: "2026-12-29T10:05:00Z" },
      { market: "btts", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 1.95, updated_at: "2026-12-29T10:05:00Z" },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: 1.52, updated_at: "2026-12-29T10:07:00Z" },
      { market: "draw_no_bet", outcome: "AWAY", bookmaker_slug: "consensus", decimal_odds: 2.35, updated_at: "2026-12-29T10:07:00Z" },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "1xbet", decimal_odds: 1.6, updated_at: "2026-12-29T10:07:00Z" }
    ]
  };

  assert.deepEqual(parseConsensusFootballOdds(payload), {
    oneXTwo: { home: 2.15, draw: 3.2, away: 3.4 },
    btts: { yes: 1.85, no: 1.95 },
    drawNoBet: { home: 1.52, away: 2.35 },
    updatedAt: "2026-12-29T10:07:00Z"
  });
});

test("accepts the API data wrapper and returns null prices for unavailable markets", () => {
  const result = parseConsensusFootballOdds({
    data: [
      { market: "1x2", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: "1.8" }
    ]
  });

  assert.deepEqual(result.oneXTwo, {
    home: 1.8,
    draw: null,
    away: null
  });
  assert.deepEqual(result.btts, { yes: null, no: null });
  assert.deepEqual(result.drawNoBet, { home: null, away: null });
  assert.equal(result.updatedAt, null);
});

test("prefers full-time BTTS and ignores first-half, second-half and in-play rows", () => {
  const result = parseConsensusFootballOdds({
    results: [
      { market: "btts", period: "1h", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 8.5 },
      { market: "btts", period: "ft", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 1.9 },
      { market: "btts", period: "2h", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 7.2 },
      { market: "btts", period: "ft", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 1.8 },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: 1.5, is_live: true }
    ]
  });

  assert.deepEqual(result.btts, { yes: 1.9, no: 1.8 });
  assert.deepEqual(result.drawNoBet, { home: null, away: null });
});

test("does not use bookmaker-specific prices when only consensus prices are available", () => {
  const result = parseConsensusFootballOdds({
    results: [
      { market: "btts", outcome: "yes", bookmaker_slug: "1xbet", decimal_odds: 1.8 },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "betway", decimal_odds: 1.5 },
      { market: "draw_no_bet", outcome: "AWAY", bookmaker_slug: "consensus", decimal_odds: null }
    ]
  });

  assert.deepEqual(result.btts, { yes: null, no: null });
  assert.deepEqual(result.drawNoBet, { home: null, away: null });
  assert.deepEqual(result.oneXTwo, { home: null, draw: null, away: null });
});
