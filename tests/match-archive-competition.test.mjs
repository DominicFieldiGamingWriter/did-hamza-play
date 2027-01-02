import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyCompetitionToMatchRecord,
  archiveRecordNeedsRefresh,
  buildMatchRecord,
  isClubFriendlyMatch,
  mergeLatestFixtureRecord,
  preferStoredMatchCompetition,
  replaceMatchRecord
} from "../lib/match-record.ts";
import { saveRefreshPageConditionally, writeArchiveConditionally } from "../lib/refresh-archive-save.ts";

const derbyLastFixture = {
  id: 214253,
  status: "finished",
  event_date: "2026-12-29T19:45:00+00:00",
  home_team_name: "Derby County",
  away_team_name: "Sheffield United",
  home_score: 2,
  away_score: 2,
  league_id: 12,
  tracked_team_type: "club",
  tracked_team_name: "Sheffield United",
  player_status: {
    played: true,
    appearance: {
      started: true,
      minutes: 81,
      subbed_off_minute: 81,
      summary: "Started. Played 81 mins."
    }
  },
  incidents: []
};

test("last-fixture archive records keep minutes when competition is missing", () => {
  const record = buildMatchRecord({
    fixture: derbyLastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(record);
  assert.equal(record.competition, "");
  assert.equal(record.minutes, 81);
  assert.equal(record.played, true);
  assert.equal(archiveRecordNeedsRefresh(record), true);
});

test("resolving the league id fills Championship without changing appearance data", () => {
  const stored = buildMatchRecord({
    fixture: derbyLastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(stored);
  const repaired = applyCompetitionToMatchRecord(stored, "Championship");
  assert.equal(repaired.competition, "Championship");
  assert.equal(repaired.minutes, stored.minutes);
  assert.equal(repaired.played, stored.played);
  assert.equal(repaired.started, stored.started);
  assert.equal(repaired.goals, stored.goals);
  assert.equal(repaired.assists, stored.assists);
  assert.equal(repaired.yellowCards, stored.yellowCards);
  assert.equal(repaired.redCards, stored.redCards);
  assert.equal(repaired.appearanceSummary, stored.appearanceSummary);
  assert.match(repaired.summary, /in the Championship/);
  assert.equal(archiveRecordNeedsRefresh(repaired), false);
});

test("complete archived matches with a competition name do not need a rewrite", () => {
  const record = buildMatchRecord({
    fixture: { ...derbyLastFixture, league_name: "Championship" },
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(record);
  assert.equal(record.competition, "Championship");
  assert.equal(archiveRecordNeedsRefresh(record), false);
});

test("refresh merge keeps stored minutes while filling a missing competition", () => {
  const stored = buildMatchRecord({
    fixture: derbyLastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  const latest = buildMatchRecord({
    fixture: { ...derbyLastFixture, competition: "Championship" },
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(stored && latest);
  const merged = mergeLatestFixtureRecord(stored, latest);
  assert.equal(merged.competition, "Championship");
  assert.equal(merged.minutes, 81);
  assert.equal(merged.appearanceSummary, stored.appearanceSummary);
});

test("published matches can reuse the latest fixture competition label", () => {
  const stored = buildMatchRecord({
    fixture: derbyLastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  const latest = buildMatchRecord({
    fixture: { ...derbyLastFixture, competition: "Championship" },
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(stored && latest);
  const published = preferStoredMatchCompetition(stored, latest);
  assert.equal(published.competition, "Championship");
  assert.equal(published.minutes, 81);
});

test("repairing a stored match replaces the empty competition record", () => {
  const stored = buildMatchRecord({
    fixture: derbyLastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(stored);
  const repaired = applyCompetitionToMatchRecord(stored, "Championship");
  const merged = replaceMatchRecord([stored], repaired);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].competition, "Championship");
  assert.equal(merged[0].minutes, 81);
});

function createPlayerPageStore(initial) {
  let row = structuredClone(initial);
  return {
    async read() {
      return structuredClone(row);
    },
    async updateIfUnchanged(patch, expectedUpdatedAt) {
      if (expectedUpdatedAt && row.updated_at !== expectedUpdatedAt) return false;
      row = {
        ...row,
        ...patch,
        player_status: patch.player_status ?? row.player_status,
        updated_at: patch.updated_at ?? row.updated_at
      };
      return true;
    },
    snapshot() {
      return structuredClone(row);
    }
  };
}

test("a backfill saved between the refresh re-read and save is kept", async () => {
  const stored = buildMatchRecord({ fixture: derbyLastFixture, playerId: 6135, playerName: "Hamza Choudhury" });
  const incoming = buildMatchRecord({
    fixture: { ...derbyLastFixture, id: 214999, kickoff_at: "2026-12-30T15:00:00.000Z" },
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(stored && incoming);
  const store = createPlayerPageStore({
    live_fixture: { id: 214253, status: "2nd_half" },
    player_status: {
      live_match: { status: "confirmed_start" },
      match_archive: [{ ...stored, archivedAt: "2026-12-29T12:00:00.000Z" }]
    },
    updated_at: "2026-12-29T12:00:00.000Z"
  });
  let reads = 0;
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: { id: 214253, status: "1st_half" },
      player_status: {
        live_match: { status: "confirmed_start", current_status: "started" },
        match_archive: store.snapshot().player_status.match_archive
      },
      updated_at: "2026-12-29T12:30:00.000Z"
    },
    readLatest: async () => {
      reads += 1;
      const snapshot = await store.read();
      if (reads === 1) {
        const wrote = await writeArchiveConditionally({
          records: [{ ...incoming, archivedAt: "2026-12-29T12:10:00.000Z" }],
          readLatest: () => store.read(),
          writeIfUnchanged: (playerStatus, updatedAt, expectedUpdatedAt) =>
            store.updateIfUnchanged({ player_status: playerStatus, updated_at: updatedAt }, expectedUpdatedAt)
        });
        assert.equal(wrote, true);
      }
      return snapshot;
    },
    writeIfUnchanged: (payload, expectedUpdatedAt) => store.updateIfUnchanged(payload, expectedUpdatedAt)
  });
  assert.equal(reads, 2);
  assert.equal(saved.player_status.match_archive.some((match) => match.fixtureId === incoming.fixtureId), true);
  assert.equal(saved.player_status.match_archive.some((match) => match.fixtureId === stored.fixtureId), true);
  assert.equal(store.snapshot().player_status.match_archive.some((match) => match.fixtureId === incoming.fixtureId), true);
});

test("a cleared live match stays cleared when refresh retries", async () => {
  const store = createPlayerPageStore({
    live_fixture: { id: 214253, status: "2nd_half" },
    player_status: { live_match: { status: "confirmed_start" }, match_archive: [] },
    updated_at: "2026-12-29T12:00:00.000Z"
  });
  let reads = 0;
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: { id: 214253, status: "2nd_half" },
      player_status: { live_match: { status: "confirmed_start" }, match_archive: [] },
      updated_at: "2026-12-29T12:30:00.000Z"
    },
    original: {
      live_fixture: { id: 214253, status: "2nd_half" },
      player_status: { live_match: { status: "confirmed_start" }, match_archive: [] }
    },
    readLatest: async () => {
      reads += 1;
      const snapshot = await store.read();
      if (reads === 1) {
        await store.updateIfUnchanged({
          live_fixture: null,
          player_status: { ...snapshot.player_status, live_match: null },
          updated_at: "2026-12-29T12:05:00.000Z"
        }, snapshot.updated_at);
      }
      return snapshot;
    },
    writeIfUnchanged: (payload, expectedUpdatedAt) => store.updateIfUnchanged(payload, expectedUpdatedAt)
  });
  assert.equal(reads, 2);
  assert.equal(saved.live_fixture, null);
  assert.equal(saved.player_status.live_match, null);
  assert.equal(store.snapshot().live_fixture, null);
  assert.equal(store.snapshot().player_status.live_match, null);
});
test("refresh minute update does not restore a live match the post-match worker cleared", async () => {
  const originalLive = { id: 214253, status: "2nd_half", current_minute: 88 };
  const originalMatch = { status: "confirmed_start" };
  const store = createPlayerPageStore({
    live_fixture: originalLive,
    player_status: {
      live_match: originalMatch,
      fixture_lifecycle: { state: "live", fixture_id: 214253 },
      post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
      match_archive: []
    },
    updated_at: "2026-12-29T12:00:00.000Z"
  });
  let reads = 0;
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: { id: 214253, status: "2nd_half", current_minute: 90 },
      player_status: {
        live_match: originalMatch,
        fixture_lifecycle: { state: "live", fixture_id: 214253 },
        post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
        match_archive: []
      },
      updated_at: "2026-12-29T12:30:00.000Z"
    },
    original: {
      live_fixture: originalLive,
      player_status: {
        live_match: originalMatch,
        fixture_lifecycle: { state: "live", fixture_id: 214253 },
        post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
        match_archive: []
      }
    },
    readLatest: async () => {
      reads += 1;
      const snapshot = await store.read();
      if (reads === 1) {
        await store.updateIfUnchanged({
          live_fixture: null,
          player_status: {
            ...snapshot.player_status,
            live_match: null,
            fixture_lifecycle: { state: "finished", fixture_id: 214253 },
            post_match_refresh: { active: false, completed: true, fixture_id: 214253 }
          },
          updated_at: "2026-12-29T12:05:00.000Z"
        }, snapshot.updated_at);
      }
      return snapshot;
    },
    writeIfUnchanged: (payload, expectedUpdatedAt) => store.updateIfUnchanged(payload, expectedUpdatedAt)
  });
  assert.equal(reads, 2);
  assert.equal(saved.live_fixture, null);
  assert.equal(saved.player_status.live_match, null);
  assert.equal(saved.player_status.fixture_lifecycle.state, "finished");
  assert.equal(saved.player_status.post_match_refresh.completed, true);
  assert.equal(store.snapshot().live_fixture, null);
  assert.equal(store.snapshot().player_status.live_match, null);
});

test("refresh full-time clear does not drop an extra-time live state stored by the scheduler", async () => {
  const originalLive = { status: "2nd_half", current_minute: 90, id: 214253 };
  const store = createPlayerPageStore({
    live_fixture: originalLive,
    player_status: {
      live_match: { status: "confirmed_start" },
      fixture_lifecycle: { state: "live", fixture_id: 214253 },
      post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
      match_archive: []
    },
    updated_at: "2026-12-29T12:00:00.000Z"
  });
  const extraTimeLive = { id: 214253, status: "extra_time", current_minute: 105 };
  let reads = 0;
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: null,
      player_status: {
        live_match: null,
        fixture_lifecycle: { state: "finished", fixture_id: 214253 },
        post_match_refresh: { active: false, completed: true, fixture_id: 214253 },
        match_archive: []
      },
      updated_at: "2026-12-29T12:30:00.000Z"
    },
    original: {
      live_fixture: { id: 214253, current_minute: 90, status: "2nd_half" },
      player_status: {
        live_match: { status: "confirmed_start" },
        fixture_lifecycle: { fixture_id: 214253, state: "live" },
        post_match_refresh: { fixture_id: 214253, completed: false, active: true },
        match_archive: []
      }
    },
    readLatest: async () => {
      reads += 1;
      const snapshot = await store.read();
      if (reads === 1) {
        await store.updateIfUnchanged({
          live_fixture: extraTimeLive,
          player_status: {
            ...snapshot.player_status,
            live_match: { status: "confirmed_start", current_status: "extra_time" },
            fixture_lifecycle: { state: "extra_time", fixture_id: 214253 },
            post_match_refresh: { active: true, completed: false, fixture_id: 214253, lifecycle_state: "live" }
          },
          updated_at: "2026-12-29T12:05:00.000Z"
        }, snapshot.updated_at);
      }
      return snapshot;
    },
    writeIfUnchanged: (payload, expectedUpdatedAt) => store.updateIfUnchanged(payload, expectedUpdatedAt)
  });
  assert.equal(reads, 2);
  assert.equal(saved.live_fixture.status, "extra_time");
  assert.equal(saved.live_fixture.current_minute, 105);
  assert.equal(saved.player_status.live_match.current_status, "extra_time");
  assert.equal(saved.player_status.fixture_lifecycle.state, "extra_time");
  assert.equal(saved.player_status.post_match_refresh.completed, false);
  assert.equal(store.snapshot().live_fixture.status, "extra_time");
});

test("refresh still owns a live clear when the latest row only reorders the same keys", async () => {
  const store = createPlayerPageStore({
    live_fixture: { status: "finished", id: 214253, current_minute: 90 },
    player_status: {
      live_match: { current_status: "finished", status: "confirmed_start" },
      fixture_lifecycle: { fixture_id: 214253, state: "live" },
      post_match_refresh: { fixture_id: 214253, active: true },
      match_archive: []
    },
    updated_at: "2026-12-29T12:00:00.000Z"
  });
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: null,
      player_status: {
        live_match: null,
        fixture_lifecycle: { state: "finished", fixture_id: 214253 },
        post_match_refresh: { active: false, completed: true, fixture_id: 214253 },
        match_archive: []
      }
    },
    original: {
      live_fixture: { id: 214253, current_minute: 90, status: "finished" },
      player_status: {
        live_match: { status: "confirmed_start", current_status: "finished" },
        fixture_lifecycle: { state: "live", fixture_id: 214253 },
        post_match_refresh: { active: true, fixture_id: 214253 },
        match_archive: []
      }
    },
    readLatest: () => store.read(),
    writeIfUnchanged: (payload, expectedUpdatedAt) => store.updateIfUnchanged(payload, expectedUpdatedAt)
  });
  assert.equal(saved.live_fixture, null);
  assert.equal(saved.player_status.live_match, null);
  assert.equal(store.snapshot().live_fixture, null);
});

test("mid-match refresh retry keeps the finished match the post-match worker stored", async () => {
  const previousMatch = { id: 214200, status: "finished", home_score: 1, away_score: 0 };
  const finishedMatch = { id: 214253, status: "finished", home_score: 2, away_score: 1 };
  const store = createPlayerPageStore({
    live_fixture: { id: 214253, status: "2nd_half", current_minute: 80 },
    last_fixture: previousMatch,
    next_fixtures: [{ id: 214300, status: "notstarted" }],
    last_full_refresh_at: "2026-12-29T11:00:00.000Z",
    last_fixture_discovery_at: "2026-12-29T11:00:00.000Z",
    player_status: {
      latest_match: { status: "confirmed_start", fixture_id: 214200 },
      live_match: { status: "confirmed_start" },
      next_match: { status: "lineup_pending", fixture_id: 214300 },
      fixture_lifecycle: { state: "live", fixture_id: 214253 },
      post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
      cancelled_fixtures: [],
      match_archive: []
    },
    updated_at: "2026-12-29T12:00:00.000Z"
  });
  let reads = 0;
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: { id: 214253, status: "2nd_half", current_minute: 82 },
      last_fixture: previousMatch,
      next_fixtures: [{ id: 214300, status: "notstarted" }],
      last_full_refresh_at: "2026-12-29T12:30:00.000Z",
      last_fixture_discovery_at: "2026-12-29T12:30:00.000Z",
      player_status: {
        latest_match: { status: "confirmed_start", fixture_id: 214200 },
        live_match: { status: "confirmed_start" },
        next_match: { status: "lineup_pending", fixture_id: 214300 },
        fixture_lifecycle: { state: "live", fixture_id: 214253 },
        post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
        cancelled_fixtures: [],
        match_archive: []
      },
      updated_at: "2026-12-29T12:30:00.000Z"
    },
    original: {
      live_fixture: { id: 214253, status: "2nd_half", current_minute: 80 },
      last_fixture: previousMatch,
      next_fixtures: [{ id: 214300, status: "notstarted" }],
      last_full_refresh_at: "2026-12-29T11:00:00.000Z",
      last_fixture_discovery_at: "2026-12-29T11:00:00.000Z",
      player_status: {
        latest_match: { status: "confirmed_start", fixture_id: 214200 },
        live_match: { status: "confirmed_start" },
        next_match: { status: "lineup_pending", fixture_id: 214300 },
        fixture_lifecycle: { state: "live", fixture_id: 214253 },
        post_match_refresh: { active: true, completed: false, fixture_id: 214253 },
        cancelled_fixtures: [],
        match_archive: []
      }
    },
    readLatest: async () => {
      reads += 1;
      const snapshot = await store.read();
      if (reads === 1) {
        await store.updateIfUnchanged({
          live_fixture: null,
          last_fixture: finishedMatch,
          next_fixtures: [{ id: 214300, status: "notstarted" }],
          last_full_refresh_at: "2026-12-29T12:10:00.000Z",
          last_fixture_discovery_at: "2026-12-29T12:10:00.000Z",
          player_status: {
            ...snapshot.player_status,
            latest_match: { status: "confirmed_start", fixture_id: 214253 },
            live_match: null,
            fixture_lifecycle: { state: "finished", fixture_id: 214253 },
            post_match_refresh: { active: false, completed: true, fixture_id: 214253 }
          },
          updated_at: "2026-12-29T12:10:00.000Z"
        }, snapshot.updated_at);
      }
      return snapshot;
    },
    writeIfUnchanged: (payload, expectedUpdatedAt) => store.updateIfUnchanged(payload, expectedUpdatedAt)
  });
  assert.equal(reads, 2);
  assert.equal(saved.last_fixture.id, finishedMatch.id);
  assert.equal(saved.player_status.latest_match.fixture_id, finishedMatch.id);
  assert.equal(saved.live_fixture, null);
  assert.equal(saved.player_status.live_match, null);
  assert.equal(saved.player_status.post_match_refresh.completed, true);
  assert.equal(store.snapshot().last_fixture.id, finishedMatch.id);
  assert.equal(store.snapshot().player_status.latest_match.fixture_id, finishedMatch.id);
});

test("a failed fixture source listing is surfaced instead of ignored", () => {
  const source = readFileSync(new URL("../lib/match-archive.ts", import.meta.url), "utf8");
  assert.match(source, /Club fixture source listing failed/);
  assert.match(source, /National fixture source listing failed/);
  assert.doesNotMatch(source, /National match archive listing failed/);
});
test("club friendlies stay excluded after the competition name is filled in", () => {
  const friendly = {
    id: 219548,
    status: "finished",
    kickoff_at: "2026-08-01T14:00:00.000Z",
    home: { name: "VfL Bochum 1848" },
    away: { name: "Sheffield United" },
    home_score: 0,
    away_score: 0,
    league_id: 99,
    tracked_team_type: "club",
    player_status: { played: false, appearance: { started: false, summary: "Not in the squad." } }
  };
  assert.equal(isClubFriendlyMatch(friendly), false);
  assert.equal(isClubFriendlyMatch({ ...friendly, competition: "Club Friendlies" }), true);
  assert.equal(buildMatchRecord({ fixture: { ...friendly, competition: "Club Friendlies" }, playerId: 6135 }), null);
});

test("archive sync and backfill resolve competition from the league id", () => {
  const source = readFileSync(new URL("../lib/match-archive.ts", import.meta.url), "utf8");
  assert.match(source, /fixtureWithResolvedCompetition\(options\.lastFixture/);
  assert.match(source, /archiveRecordNeedsRefresh/);
  assert.match(source, /applyCompetitionToMatchRecord\(existing, competition\)/);
  assert.match(source, /getLeagueById/);
});
