import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HAMZA_PROPLINE_TARGET,
  oddsRefreshIntervalMs,
  refreshStoredPlayerOdds
} from "../lib/propline-odds.ts";
import { saveRefreshPageConditionally } from "../lib/refresh-archive-save.ts";

const fixture = {
  id: 214300,
  tracked_team_type: "club",
  home_team_name: "Sheffield United",
  away_team_name: "Burnley",
  date: "2027-01-04T15:00:00.000Z"
};

const storedOdds = {
  event_id: "evt-1",
  sport_key: "soccer_championship",
  match: "Sheffield United vs Burnley",
  commence_time: "2027-01-04T15:00:00.000Z",
  updated_at: "2027-01-02T00:00:00.000Z",
  markets: {
    first_goalscorer: { price: 21, bookmaker_count: 1 },
    anytime_goalscorer: { price: 8, bookmaker_count: 1 },
    to_be_booked: { price: 2.1, bookmaker_count: 1 },
    player_to_assist: { price: 6, bookmaker_count: 1 }
  }
};

function oddsPayload(markets) {
  return {
    id: "evt-1",
    sport_key: "soccer_championship",
    home_team: "Sheffield United",
    away_team: "Burnley",
    commence_time: fixture.date,
    bookmakers: [{
      key: "draftkings",
      markets
    }]
  };
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(body == null ? "" : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers }
  });
}

async function withFetch(handler, run) {
  const original = globalThis.fetch;
  const calls = [];
  process.env.PROPLINE_API_KEY = "test-key";
  globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    return handler(url);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

test("odds refresh intervals follow the kick-off windows", () => {
  const now = Date.parse("2027-01-02T00:00:00.000Z");
  assert.equal(oddsRefreshIntervalMs("2027-01-05T00:00:00.000Z", now), 12 * 60 * 60 * 1000);
  assert.equal(oddsRefreshIntervalMs("2027-01-03T12:00:00.000Z", now), 6 * 60 * 60 * 1000);
  assert.equal(oddsRefreshIntervalMs("2027-01-02T04:00:00.000Z", now), 60 * 60 * 1000);
});

test("a deploy refresh skips PropLine when the odds interval has not elapsed", async () => {
  await withFetch(() => {
    throw new Error("PropLine should not be called");
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: {
        fixture: { id: "214300", kickoff: fixture.date, home: "Sheffield United", away: "Burnley" },
        last_attempt_at: "2027-01-02T06:30:00.000Z",
        daily_remaining: 800
      },
      preferredFixture: fixture,
      fixtureListOk: true,
      now: Date.parse("2027-01-02T07:00:00.000Z")
    });
    assert.equal(calls.length, 0);
    assert.equal(result.odds.updated_at, storedOdds.updated_at);
    assert.equal(result.odds.event_id, "evt-1");
  });
});

test("stored odds call the matching event directly", async () => {
  await withFetch((url) => {
    assert.match(url, /\/events\/evt-1\/odds\?/);
    assert.match(url, /first_goal_scorer/);
    return jsonResponse(oddsPayload([
      { key: "anytime_goal_scorer", outcomes: [{ name: "Yes", description: "Hamza Choudhury", price: 700 }] }
    ]), 200, { "x-daily-used": "12", "x-daily-remaining": "988", "x-daily-reset": "2027-01-03T00:00:00.000Z" });
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: { last_attempt_at: "2027-01-01T00:00:00.000Z", rediscover: false },
      preferredFixture: fixture,
      fixtureListOk: true,
      now: Date.parse("2027-01-02T12:00:00.000Z")
    });
    assert.equal(calls.length, 1);
    assert.equal(result.odds.markets.anytime_goalscorer.price, 8);
    assert.equal(result.odds.markets.first_goalscorer.price, 21);
    assert.equal(result.refresh.daily_remaining, 988);
    assert.equal(result.refresh.last_outcome, "updated");
  });
});

test("a fixture change discovers once and requests only the matching event", async () => {
  await withFetch((url) => {
    if (url.includes("/events/evt-2/odds")) {
      return jsonResponse({
        ...oddsPayload([
          { key: "anytime_goal_scorer", outcomes: [{ name: "Yes", description: "Hamza Choudhury", price: 650 }] }
        ]),
        id: "evt-2",
        away_team: "Leeds United",
        commence_time: "2027-01-10T15:00:00.000Z"
      });
    }
    if (url.includes("/soccer_championship/events")) {
      return jsonResponse([
        { id: "evt-2", sport_key: "soccer_championship", home_team: "Sheffield United", away_team: "Leeds United", commence_time: "2027-01-10T15:00:00.000Z" },
        { id: "evt-3", sport_key: "soccer_championship", home_team: "Sheffield United", away_team: "West Brom", commence_time: "2027-01-17T15:00:00.000Z" }
      ]);
    }
    throw new Error(`unexpected ${url}`);
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: { last_attempt_at: "2027-01-01T00:00:00.000Z" },
      preferredFixture: { ...fixture, id: 214400, away_team_name: "Leeds United", date: "2027-01-10T15:00:00.000Z" },
      fixtureListOk: true,
      now: Date.parse("2027-01-02T12:00:00.000Z")
    });
    assert.equal(calls.length, 2);
    assert.equal(calls.some((url) => url.includes("evt-3")), false);
    assert.equal(result.odds.event_id, "evt-2");
    assert.equal(result.odds.markets.anytime_goalscorer.price, 7.5);
  });
});

test("a 429 backs off and keeps the stored odds", async () => {
  await withFetch(() => jsonResponse({ error: "slow down" }, 429, {
    "retry-after": "120",
    "x-daily-remaining": "40",
    "x-daily-used": "960"
  }), async (calls) => {
    const now = Date.parse("2027-01-02T12:00:00.000Z");
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: { last_attempt_at: "2027-01-01T00:00:00.000Z" },
      preferredFixture: fixture,
      fixtureListOk: true,
      now
    });
    assert.equal(calls.length, 1);
    assert.equal(result.odds.updated_at, storedOdds.updated_at);
    assert.equal(result.refresh.last_outcome, "backoff");
    assert.equal(result.refresh.backoff_until, "2027-01-02T12:02:00.000Z");
    assert.equal(result.refresh.daily_remaining, 40);
  });
});

test("odds are cleared when the next fixture changes and no matching prices arrive", async () => {
  await withFetch((url) => {
    if (url.includes("/events?" ) || url.endsWith("/events")) return jsonResponse([]);
    return jsonResponse([]);
  }, async () => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: { last_attempt_at: "2027-01-01T00:00:00.000Z" },
      preferredFixture: { ...fixture, id: 214500, away_team_name: "Leeds United", date: "2027-01-10T15:00:00.000Z" },
      fixtureListOk: true,
      now: Date.parse("2027-01-02T12:00:00.000Z")
    });
    assert.equal(result.odds, null);
    assert.equal(result.refresh.last_outcome, "no_matching_event");
  });
});

test("an exhausted quota stops blocking after the daily reset", async () => {
  await withFetch((url) => {
    assert.match(url, /\/events\/evt-1\/odds\?/);
    return jsonResponse(oddsPayload([
      { key: "anytime_goal_scorer", outcomes: [{ name: "Yes", description: "Hamza Choudhury", price: 700 }] }
    ]));
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: {
        fixture: { id: "214300", kickoff: fixture.date, home: "Sheffield United", away: "Burnley" },
        last_attempt_at: "2027-01-01T10:00:00.000Z",
        daily_remaining: 0,
        daily_reset: "2027-01-02T00:00:00.000Z"
      },
      preferredFixture: fixture,
      fixtureListOk: true,
      now: Date.parse("2027-01-02T00:05:00.000Z")
    });
    assert.equal(calls.length, 1);
    assert.equal(result.refresh.last_outcome, "updated");
  });
});

test("missing quota headers stay unknown and do not block odds", async () => {
  const { parsePlayerOddsRefresh } = await import("../lib/propline-odds.ts");
  assert.equal(parsePlayerOddsRefresh({ daily_used: null, daily_remaining: null }).daily_remaining, null);
  assert.equal(parsePlayerOddsRefresh({ daily_used: null, daily_remaining: null }).daily_used, null);
  await withFetch((url) => {
    assert.match(url, /\/events\/evt-1\/odds\?/);
    return jsonResponse(oddsPayload([
      { key: "anytime_goal_scorer", outcomes: [{ name: "Yes", description: "Hamza Choudhury", price: 700 }] }
    ]));
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: {
        fixture: { id: "214300", kickoff: fixture.date, home: "Sheffield United", away: "Burnley" },
        last_attempt_at: "2027-01-01T00:00:00.000Z",
        daily_used: null,
        daily_remaining: null
      },
      preferredFixture: fixture,
      fixtureListOk: true,
      now: Date.parse("2027-01-02T12:00:00.000Z")
    });
    assert.equal(calls.length, 1);
    assert.equal(result.refresh.daily_remaining, null);
  });
});

test("a fixture change fetches odds on the next run instead of waiting out the old interval", async () => {
  await withFetch((url) => {
    if (url.includes("/events/evt-2/odds")) {
      return jsonResponse({
        ...oddsPayload([
          { key: "anytime_goal_scorer", outcomes: [{ name: "Yes", description: "Hamza Choudhury", price: 650 }] }
        ]),
        id: "evt-2",
        away_team: "Leeds United",
        commence_time: "2027-01-10T15:00:00.000Z"
      });
    }
    if (url.includes("/events")) {
      return jsonResponse([
        { id: "evt-2", sport_key: "soccer_championship", home_team: "Sheffield United", away_team: "Leeds United", commence_time: "2027-01-10T15:00:00.000Z" }
      ]);
    }
    throw new Error(`unexpected ${url}`);
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: {
        fixture: { id: "214300", kickoff: fixture.date, home: "Sheffield United", away: "Burnley" },
        last_attempt_at: "2027-01-02T11:30:00.000Z"
      },
      preferredFixture: { ...fixture, id: 214400, away_team_name: "Leeds United", date: "2027-01-10T15:00:00.000Z" },
      fixtureListOk: true,
      now: Date.parse("2027-01-02T12:00:00.000Z")
    });
    assert.equal(calls.length > 0, true);
    assert.equal(result.odds.event_id, "evt-2");
  });
});

test("the football scheduler refreshes Hamza odds without a full page refresh", () => {
  const source = readFileSync(new URL("../lib/football-jobs.ts", import.meta.url), "utf8");
  const start = source.indexOf("async function refreshHamzaOddsOnly");
  const end = source.indexOf("async function markFixtureCancelled");
  const oddsStep = source.slice(start, end);
  assert.match(oddsStep, /refreshStoredPlayerOdds/);
  assert.doesNotMatch(oddsStep, /refreshPlayerPage/);
  assert.match(source, /await refreshHamzaOddsOnly\(\)/);
});

test("sorted key comparison treats reordered odds records as unchanged", async () => {
  const { sameStoredJson } = await import("../lib/propline-odds.ts");
  assert.equal(sameStoredJson(
    { event_id: "evt-1", markets: { anytime_goalscorer: { price: 8, bookmaker_count: 1 } } },
    { markets: { anytime_goalscorer: { bookmaker_count: 1, price: 8 } }, event_id: "evt-1" }
  ), true);
  const source = readFileSync(new URL("../lib/football-jobs.ts", import.meta.url), "utf8");
  const oddsStep = source.slice(source.indexOf("async function refreshHamzaOddsOnly"), source.indexOf("async function markFixtureCancelled"));
  assert.match(oddsStep, /sameStoredJson/);
  assert.match(oddsStep, /if \(saved && !oddsUnchanged\) await refreshView\(\)/);
});

test("started, live and finished fixtures are not used for odds", async () => {
  const { selectOddsClubFixture } = await import("../lib/propline-odds.ts");
  const now = Date.parse("2027-01-02T16:00:00.000Z");
  assert.equal(selectOddsClubFixture([
    { id: 1, tracked_team_type: "club", status: "live", date: "2027-01-02T15:00:00.000Z", home_team_name: "Sheffield United", away_team_name: "Burnley" },
    { id: 2, tracked_team_type: "club", status: "finished", date: "2027-01-02T12:00:00.000Z", home_team_name: "Sheffield United", away_team_name: "Leeds United" },
    { id: 3, tracked_team_type: "club", status: "notstarted", date: "2027-01-02T15:30:00.000Z", home_team_name: "Sheffield United", away_team_name: "West Brom" },
    { id: 4, tracked_team_type: "club", status: "notstarted", date: "2027-01-10T15:00:00.000Z", home_team_name: "Sheffield United", away_team_name: "Norwich" }
  ], now)?.id, 4);
});

test("a fixture change still waits for an active backoff", async () => {
  await withFetch(() => {
    throw new Error("PropLine should not be called during backoff");
  }, async (calls) => {
    const result = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: {
        fixture: { id: "214300", kickoff: fixture.date, home: "Sheffield United", away: "Burnley" },
        last_attempt_at: "2027-01-02T11:50:00.000Z",
        backoff_until: "2027-01-02T12:30:00.000Z"
      },
      preferredFixture: { ...fixture, id: 214400, away_team_name: "Leeds United", date: "2027-01-10T15:00:00.000Z" },
      fixtureListOk: true,
      now: Date.parse("2027-01-02T12:00:00.000Z")
    });
    assert.equal(calls.length, 0);
    assert.equal(result.refresh.backoff_until, "2027-01-02T12:30:00.000Z");
  });
});

test("no future club fixture does not call PropLine again within 12 hours", async () => {
  await withFetch(() => {
    throw new Error("PropLine should not be called without a future club fixture");
  }, async (calls) => {
    const first = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: storedOdds,
      previousRefresh: { last_attempt_at: "2027-01-02T00:00:00.000Z" },
      preferredFixture: { ...fixture, status: "finished", date: "2027-01-02T12:00:00.000Z" },
      storedFixtures: [],
      fixtureListOk: true,
      now: Date.parse("2027-01-02T16:00:00.000Z")
    });
    const second = await refreshStoredPlayerOdds({
      target: HAMZA_PROPLINE_TARGET,
      previous: first.odds,
      previousRefresh: first.refresh,
      preferredFixture: null,
      storedFixtures: [],
      fixtureListOk: false,
      now: Date.parse("2027-01-02T16:05:00.000Z")
    });
    assert.equal(calls.length, 0);
    assert.equal(first.refresh.last_outcome, "no_supported_fixture");
    assert.equal(second.refresh.last_attempt_at, first.refresh.last_attempt_at);
  });
});

test("player odds refresh survives the three-way merge", async () => {
  const refreshRecord = {
    fixture: { id: "214300", kickoff: fixture.date, home: "Sheffield United", away: "Burnley" },
    last_attempt_at: "2027-01-02T12:00:00.000Z",
    daily_remaining: 900,
    last_outcome: "updated"
  };
  const saved = await saveRefreshPageConditionally({
    payload: {
      player_status: {
        player_odds: storedOdds,
        player_odds_refresh: refreshRecord,
        match_archive: []
      }
    },
    original: {
      player_status: {
        player_odds: storedOdds,
        player_odds_refresh: { last_outcome: "empty_odds" },
        match_archive: []
      }
    },
    readLatest: async () => ({
      updated_at: "2027-01-02T12:00:00.000Z",
      player_status: {
        player_odds: storedOdds,
        player_odds_refresh: { last_outcome: "empty_odds" },
        match_archive: []
      }
    }),
    writeIfUnchanged: async () => true
  });
  assert.equal(saved.player_status.player_odds_refresh.last_outcome, "updated");
  assert.equal(saved.player_status.player_odds_refresh.daily_remaining, 900);
  assert.equal(saved.player_status.player_odds.event_id, "evt-1");
});
