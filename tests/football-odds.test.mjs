import test from "node:test";
import assert from "node:assert/strict";
import { parseConsensusFootballOdds } from "../lib/football-odds.ts";

test("parses consensus 1X2, BTTS, Draw No Bet, over/under 2.5 and both clean-sheet sides", () => {
  const payload = {
    results: [
      { market: "1x2", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: "2.15", updated_at: "2026-12-29T10:00:00Z" },
      { market: "1x2", outcome: "DRAW", bookmaker_slug: "consensus", decimal_odds: 3.2, updated_at: "2026-12-29T10:00:00Z" },
      { market: "1x2", outcome: "AWAY", bookmaker_slug: "consensus", decimal_odds: 3.4, updated_at: "2026-12-29T10:00:00Z" },
      { market: "btts", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 1.85, updated_at: "2026-12-29T10:05:00Z" },
      { market: "btts", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 1.95, updated_at: "2026-12-29T10:05:00Z" },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: 1.52, updated_at: "2026-12-29T10:07:00Z" },
      { market: "draw_no_bet", outcome: "AWAY", bookmaker_slug: "consensus", decimal_odds: 2.35, updated_at: "2026-12-29T10:07:00Z" },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "1xbet", decimal_odds: 1.6, updated_at: "2026-12-29T10:07:00Z" },
      { market: "over_under_25", line: 1.5, period: "ft", outcome: "over", bookmaker_slug: "consensus", decimal_odds: 1.2 },
      { market: "over_under_25", line: 2.5, period: "ft", outcome: "over", bookmaker_slug: "consensus", decimal_odds: 1.91 },
      { market: "over_under_25", line: 2.5, period: "ft", outcome: "under", bookmaker_slug: "consensus", decimal_odds: 1.93 },
      { market: "over_under_25", line: 2.5, period: "1h", outcome: "over", bookmaker_slug: "consensus", decimal_odds: 8.5 },
      { market: "clean_sheet_home", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 1.72, updated_at: "2026-12-29T10:10:00Z" },
      { market: "clean_sheet_home", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 2.05, updated_at: "2026-12-29T10:10:00Z" },
      { market: "clean_sheet_away", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 2.1, updated_at: "2026-12-29T10:10:00Z" },
      { market: "clean_sheet_away", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 1.7, updated_at: "2026-12-29T10:10:00Z" }
    ]
  };

  assert.deepEqual(parseConsensusFootballOdds(payload), {
    oneXTwo: { home: 2.15, draw: 3.2, away: 3.4 },
    btts: { yes: 1.85, no: 1.95 },
    drawNoBet: { home: 1.52, away: 2.35 },
    overUnder25: { over: 1.91, under: 1.93 },
    cleanSheetHome: { yes: 1.72, no: 2.05 },
    cleanSheetAway: { yes: 2.1, no: 1.7 },
    updatedAt: "2026-12-29T10:10:00Z"
  });
});

test("accepts the API data wrapper and returns null prices for unavailable markets", () => {
  const result = parseConsensusFootballOdds({
    data: [
      { market: "1x2", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: "1.8" }
    ]
  });

  assert.deepEqual(result.oneXTwo, { home: 1.8, draw: null, away: null });
  assert.deepEqual(result.btts, { yes: null, no: null });
  assert.deepEqual(result.drawNoBet, { home: null, away: null });
  assert.deepEqual(result.overUnder25, { over: null, under: null });
  assert.deepEqual(result.cleanSheetHome, { yes: null, no: null });
  assert.deepEqual(result.cleanSheetAway, { yes: null, no: null });
  assert.equal(result.updatedAt, null);
});

test("uses full-time, pre-match rows and ignores first-half, second-half and live prices", () => {
  const result = parseConsensusFootballOdds({
    results: [
      { market: "btts", period: "1h", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 8.5 },
      { market: "btts", period: "ft", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 1.9 },
      { market: "btts", period: "2h", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 7.2 },
      { market: "btts", period: "ft", outcome: "no", bookmaker_slug: "consensus", decimal_odds: 1.8 },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "consensus", decimal_odds: 1.5, is_live: true },
      { market: "over_under_25", line: 2.5, period: "1h", outcome: "over", bookmaker_slug: "consensus", decimal_odds: 8.5 },
      { market: "clean_sheet_home", period: "2h", outcome: "yes", bookmaker_slug: "consensus", decimal_odds: 8.5 }
    ]
  });

  assert.deepEqual(result.btts, { yes: 1.9, no: 1.8 });
  assert.deepEqual(result.drawNoBet, { home: null, away: null });
  assert.deepEqual(result.overUnder25, { over: null, under: null });
  assert.deepEqual(result.cleanSheetHome, { yes: null, no: null });
});

test("does not use bookmaker-specific prices in place of consensus prices", () => {
  const result = parseConsensusFootballOdds({
    results: [
      { market: "btts", outcome: "yes", bookmaker_slug: "1xbet", decimal_odds: 1.8 },
      { market: "draw_no_bet", outcome: "HOME", bookmaker_slug: "betway", decimal_odds: 1.5 },
      { market: "draw_no_bet", outcome: "AWAY", bookmaker_slug: "consensus", decimal_odds: null },
      { market: "over_under_25", line: 2.5, outcome: "over", bookmaker_slug: "pinnacle", decimal_odds: 1.8 },
      { market: "clean_sheet_away", outcome: "yes", bookmaker_slug: "1xbet", decimal_odds: 2.0 }
    ]
  });

  assert.deepEqual(result.btts, { yes: null, no: null });
  assert.deepEqual(result.drawNoBet, { home: null, away: null });
  assert.deepEqual(result.overUnder25, { over: null, under: null });
  assert.deepEqual(result.cleanSheetHome, { yes: null, no: null });
  assert.deepEqual(result.cleanSheetAway, { yes: null, no: null });
  assert.deepEqual(result.oneXTwo, { home: null, draw: null, away: null });
});
