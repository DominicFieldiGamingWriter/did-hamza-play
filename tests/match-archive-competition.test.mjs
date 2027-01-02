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

test("a backfill saved between the refresh re-read and save is kept", async () => {
  const stored = buildMatchRecord({ fixture: derbyLastFixture, playerId: 6135, playerName: "Hamza Choudhury" });
  const incoming = buildMatchRecord({
    fixture: { ...derbyLastFixture, id: 214999, kickoff_at: "2026-12-30T15:00:00.000Z" },
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(stored && incoming);
  let updatedAt = "2026-12-29T12:00:00.000Z";
  let archive = [{ ...stored, archivedAt: "2026-12-29T12:00:00.000Z" }];
  let liveFixture = { id: 214253, status: "2nd_half" };
  let liveMatch = { status: "confirmed_start" };
  let reads = 0;
  const readLatest = async () => ({
    player_status: { match_archive: archive, live_match: liveMatch },
    live_fixture: liveFixture,
    updated_at: updatedAt
  });
  const writeArchive = async (playerStatus, nextUpdatedAt, expectedUpdatedAt) => {
    if (expectedUpdatedAt !== updatedAt) return false;
    archive = playerStatus.match_archive;
    liveMatch = playerStatus.live_match ?? liveMatch;
    updatedAt = nextUpdatedAt;
    return true;
  };
  const saved = await saveRefreshPageConditionally({
    payload: {
      id: 1,
      live_fixture: null,
      player_status: { match_archive: archive, live_match: null },
      updated_at: "2026-12-29T12:30:00.000Z"
    },
    startedUpdatedAt: updatedAt,
    readLatest: async () => {
      reads += 1;
      const snapshot = await readLatest();
      if (reads === 1) {
        const wrote = await writeArchiveConditionally({
          records: [{ ...incoming, archivedAt: "2026-12-29T12:10:00.000Z" }],
          readLatest,
          writeIfUnchanged: writeArchive
        });
        assert.equal(wrote, true);
        liveFixture = { id: 214253, status: "halftime" };
        liveMatch = { status: "confirmed_start", current_status: "started" };
      }
      return snapshot;
    },
    writeIfUnchanged: async (payload, expectedUpdatedAt) => {
      if (expectedUpdatedAt !== updatedAt) return false;
      archive = payload.player_status.match_archive;
      liveFixture = payload.live_fixture;
      liveMatch = payload.player_status.live_match;
      updatedAt = payload.updated_at;
      return true;
    }
  });
  assert.equal(reads, 2);
  assert.equal(saved.player_status.match_archive.some((match) => match.fixtureId === incoming.fixtureId), true);
  assert.equal(saved.player_status.match_archive.some((match) => match.fixtureId === stored.fixtureId), true);
  assert.equal(saved.live_fixture.status, "halftime");
  assert.equal(saved.player_status.live_match.current_status, "started");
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
