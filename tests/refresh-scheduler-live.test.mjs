import test from "node:test";
import assert from "node:assert/strict";

const TEAM_ID = 10;
const PLAYER_ID = 6135;
const LIVE_ID = 9001;
const LAST_ID = 9000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function createWorld() {
  const kickoff = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const lastKickoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const world = {
    phase: "upcoming",
    page: {
      id: 1,
      player_id: PLAYER_ID,
      player_name: "Hamza Choudhury",
      team_id: TEAM_ID,
      team_name: "Sheffield United",
      live_fixture: null,
      last_fixture: null,
      next_fixtures: [],
      player_status: {},
      updated_at: "2027-01-02T00:00:00.000Z",
      last_full_refresh_at: new Date().toISOString(),
      last_fixture_discovery_at: new Date().toISOString()
    },
    shared: [],
    archive: [],
    kickoff,
    lastKickoff,
    upcomingKickoff: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
  };

  const fixture = (id, status, date, scores = false) => ({
    id,
    status,
    date,
    event_date: date,
    home_team: { id: TEAM_ID, name: "Sheffield United" },
    away_team: { id: 11, name: "Derby County" },
    home_team_id: TEAM_ID,
    away_team_id: 11,
    home_score: scores ? 1 : null,
    away_score: scores ? 0 : null,
    league: { id: 12, name: "Championship" },
    league_name: "Championship"
  });

  world.currentFixture = () => {
    if (world.phase === "upcoming") return fixture(LIVE_ID, "notstarted", world.upcomingKickoff);
    if (world.phase === "live") return fixture(LIVE_ID, "1st_half", world.kickoff, true);
    if (world.phase === "finished" || world.phase === "cleared") return fixture(LIVE_ID, "finished", world.kickoff, true);
    return fixture(LIVE_ID, "notstarted", world.kickoff);
  };

  world.fetch = async (input, init = {}) => {
    const href = typeof input === "string" ? input : input?.href ?? input?.url;
    const url = new URL(href);
    const method = (init.method ?? (typeof input === "string" ? "GET" : input.method) ?? "GET").toUpperCase();
    if (url.hostname === "sports.bzzoiro.com") return world.bsd(url);
    if (url.pathname.startsWith("/rest/v1/")) return world.rest(url, method, init);
    return json({ error: `unhandled ${url.href}` }, 500);
  };

  world.bsd = (url) => {
    const path = url.pathname.replace("/api/v2", "");
    if (path === `/players/${PLAYER_ID}/`) {
      return json({ id: PLAYER_ID, name: "Hamza Choudhury", team: { id: TEAM_ID, name: "Sheffield United" }, current_team: { id: TEAM_ID, name: "Sheffield United" } });
    }
    if (path === `/teams/${TEAM_ID}/`) return json({ id: TEAM_ID, name: "Sheffield United" });
    if (path === `/teams/${TEAM_ID}/squad/`) return json([{ id: PLAYER_ID, name: "Hamza Choudhury" }]);
    if (path === "/events/live/") {
      return json(world.phase === "live" ? [world.currentFixture()] : []);
    }
    if (path === "/events/") {
      const status = url.searchParams.get("status");
      const current = world.currentFixture();
      const last = fixture(LAST_ID, "finished", world.lastKickoff, true);
      if (status === "finished") {
        const rows = [last];
        if (world.phase === "finished" || world.phase === "cleared") rows.unshift(current);
        return json(rows);
      }
      if (status === "upcoming") return json(world.phase === "upcoming" ? [current] : []);
      return json([last, current]);
    }
    if (path === `/events/${LIVE_ID}/` || path === `/events/${LAST_ID}/`) {
      return json(path.includes(String(LIVE_ID)) ? world.currentFixture() : fixture(LAST_ID, "finished", world.lastKickoff, true));
    }
    if (path.endsWith("/lineups/") || path.endsWith("/player-stats/") || path.endsWith("/incidents/") || path.endsWith("/odds/")) return json([]);
    if (path.startsWith("/teams/") || path.startsWith("/players/")) return json([]);
    return json([]);
  };

  world.rest = (url, method, init) => {
    const table = url.pathname.replace("/rest/v1/", "");
    const body = init.body ? JSON.parse(init.body) : null;
    if (table.startsWith("rpc/")) return json(true);
    if (table === "bsd_api_circuit_breaker") return json({ blocked_until: null, provider_code: null });
    if (table === "bsd_worker_locks") return json([]);
    if (table === "player_page") {
      if (method === "GET") return json(world.page);
      if (method === "PATCH" || method === "POST") {
        const expected = url.searchParams.get("updated_at");
        if (expected && expected !== `eq.${world.page.updated_at}`) return json(null);
        world.page = { ...world.page, ...body, updated_at: body.updated_at ?? new Date().toISOString() };
        return json({ id: 1 });
      }
    }
    if (table === "shared_live_fixtures") {
      if (method === "GET") {
        const current = world.currentFixture();
        return json(world.shared.map((row) => ({
          ...row,
          snapshot: row.snapshot ? { ...row.snapshot, ...current, id: row.fixture_id, date: row.kickoff_at } : row.snapshot,
          provider_status: current.status,
          lifecycle_state: current.status === "finished" ? "finished" : current.status === "1st_half" ? "live" : row.lifecycle_state
        })));
      }
      if (method === "POST") {
        const row = Array.isArray(body) ? body[0] : body;
        const index = world.shared.findIndex((item) => item.fixture_id === row.fixture_id && item.kickoff_at === row.kickoff_at);
        if (index >= 0) world.shared[index] = { ...world.shared[index], ...row };
        else world.shared.push({ lifecycle_state: "requested", snapshot: null, checked_at: null, ...row });
        return json(row);
      }
      if (method === "PATCH") {
        world.shared = world.shared.map((row) => ({ ...row, ...body }));
        return json(world.shared);
      }
    }
    if (table === "player_match_archive") {
      if (method === "GET") return json(world.archive);
      if (method === "POST") {
        world.archive.push(body);
        return json(body);
      }
    }
    if (method === "GET") return json([]);
    return json([]);
  };

  return world;
}

async function withWorld(run) {
  const world = createWorld();
  const originalFetch = globalThis.fetch;
  process.env.SUPABASE_URL = "https://hamza-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  process.env.BSD_API_KEY = "test-bsd-key";
  globalThis.fetch = world.fetch;
  try {
    await run(world);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("refresh then scheduler keeps live ownership through kick-off, live, full time and cleared", async () => {
  await withWorld(async (world) => {
    const { refreshPlayerPage } = await import("../lib/refresh.ts");
    const { runFootballScheduler } = await import("../lib/football-jobs.ts");

    world.phase = "upcoming";
    await refreshPlayerPage({ forceReferenceRefresh: true });
    assert.equal(world.page.live_fixture, null);
    assert.equal((world.page.next_fixtures ?? []).some((fixture) => Number(fixture?.id) === LIVE_ID), true);

    world.phase = "live";
    await refreshPlayerPage({ forceReferenceRefresh: true });
    assert.equal(Number(world.page.live_fixture?.id), LIVE_ID);

    await runFootballScheduler();
    assert.equal(Number(world.page.live_fixture?.id), LIVE_ID);

    world.phase = "finished";
    world.kickoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    if (world.page.live_fixture) world.page.live_fixture = { ...world.page.live_fixture, date: world.kickoff, event_date: world.kickoff };
    if (world.page.player_status?.post_match_refresh) {
      world.page.player_status.post_match_refresh = {
        ...world.page.player_status.post_match_refresh,
        kickoff_at: world.kickoff,
        next_check_at: new Date(Date.now() - 60_000).toISOString()
      };
    }
    await refreshPlayerPage({ forceReferenceRefresh: true });
    assert.equal(world.page.live_fixture, null);
    assert.equal(world.page.player_status?.post_match_refresh?.completed, true);

    world.phase = "cleared";
    await runFootballScheduler();
    assert.equal(world.page.live_fixture, null);
  });
});

test("scheduler then refresh keeps live ownership through kick-off, live, full time and cleared", async () => {
  await withWorld(async (world) => {
    const { refreshPlayerPage } = await import("../lib/refresh.ts");
    const { runFootballScheduler } = await import("../lib/football-jobs.ts");

    world.phase = "upcoming";
    await refreshPlayerPage({ forceReferenceRefresh: true });
    world.phase = "live";
    world.page.next_fixtures = (world.page.next_fixtures ?? []).map((fixture) => (
      Number(fixture?.id) === LIVE_ID ? { ...fixture, date: world.kickoff, event_date: world.kickoff } : fixture
    ));
    await runFootballScheduler();
    assert.equal(Number(world.page.live_fixture?.id), LIVE_ID);

    await refreshPlayerPage({ forceReferenceRefresh: true });
    assert.equal(Number(world.page.live_fixture?.id), LIVE_ID);

    world.phase = "finished";
    world.kickoff = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    if (world.page.live_fixture) world.page.live_fixture = { ...world.page.live_fixture, date: world.kickoff, event_date: world.kickoff };
    if (world.page.player_status?.post_match_refresh) {
      world.page.player_status.post_match_refresh = {
        ...world.page.player_status.post_match_refresh,
        kickoff_at: world.kickoff,
        next_check_at: new Date(Date.now() - 60_000).toISOString()
      };
    }
    await runFootballScheduler();
    assert.equal(world.page.live_fixture, null);

    await refreshPlayerPage({ forceReferenceRefresh: true });
    assert.equal(world.page.live_fixture, null);
    world.phase = "cleared";
    assert.equal(world.page.player_status?.live_match ?? null, null);
  });
});
