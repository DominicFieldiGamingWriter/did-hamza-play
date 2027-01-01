import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getVerifiedBangladeshFinishedFixtures,
  getVerifiedBangladeshUpcomingFixtures,
  latestVerifiedBangladeshFinishedFixture,
  mergeNationalFixtures,
  nationalFixtureMatchKey
} from "../lib/bangladesh-national-fixtures.ts";
import { buildMatchRecord, buildSeasonStats, currentSeasonStart } from "../lib/match-record.ts";

const seasonStart = currentSeasonStart(new Date("2026-12-31T00:00:00.000Z")).getTime();

test("verified Bangladesh fixtures cover every senior 2026/27 match BSD does not list", () => {
  const fixtures = getVerifiedBangladeshFinishedFixtures(seasonStart);
  assert.equal(fixtures.length, 6);
  assert.deepEqual(
    fixtures.map((fixture) => `${fixture.date.slice(0, 10)} ${fixture.home.name} ${fixture.home_score}-${fixture.away_score} ${fixture.away.name}`),
    [
      "2026-11-14 Bangladesh 0-1 Pakistan",
      "2026-11-11 Bangladesh 4-0 Sri Lanka",
      "2026-11-05 Bhutan 0-1 Bangladesh",
      "2026-10-01 Indonesia 9-2 Bangladesh",
      "2026-09-28 Singapore 1-0 Bangladesh",
      "2026-09-25 Bangladesh 0-3 Malaysia"
    ]
  );
  assert.equal(getVerifiedBangladeshUpcomingFixtures(Date.parse("2026-12-31T00:00:00.000Z")).length, 0);
  assert.equal(latestVerifiedBangladeshFinishedFixture(Date.parse("2026-12-31T00:00:00.000Z"))?.away.name, "Pakistan");
});

test("verified Bangladesh archive records keep minutes, goals, assists and cards", () => {
  const records = getVerifiedBangladeshFinishedFixtures(seasonStart).map((fixture) =>
    buildMatchRecord({
      fixture,
      playerId: 6135,
      playerName: "Hamza Choudhury",
      incidents: fixture.incidents
    })
  );
  assert.equal(records.every(Boolean), true);
  const byOpponent = Object.fromEntries(
    records.map((record) => {
      const opponent = record.homeName === "Bangladesh" ? record.awayName : record.homeName;
      return [opponent, record];
    })
  );

  assert.equal(byOpponent.Malaysia.minutes, 90);
  assert.equal(byOpponent.Malaysia.goals, 0);
  assert.equal(byOpponent.Malaysia.assists, 0);
  assert.equal(byOpponent.Singapore.minutes, 90);
  assert.equal(byOpponent.Indonesia.minutes, 90);
  assert.equal(byOpponent.Bhutan.played, false);
  assert.equal(byOpponent.Bhutan.appearanceSummary, "Not in the squad");
  assert.equal(byOpponent["Sri Lanka"].minutes, 90);
  assert.equal(byOpponent["Sri Lanka"].goals, 1);
  assert.equal(byOpponent["Sri Lanka"].assists, 0);
  assert.equal(byOpponent["Sri Lanka"].yellowCards, 0);
  assert.equal(byOpponent["Sri Lanka"].redCards, 0);
  assert.equal(byOpponent.Pakistan.minutes, 90);
  assert.equal(byOpponent.Pakistan.goals, 0);

  const stats = buildSeasonStats(records, new Date("2026-12-31T00:00:00.000Z"));
  assert.equal(stats.nationalAppearances, 5);
  assert.equal(stats.goals, 1);
  assert.equal(stats.assists, 0);
  assert.equal(stats.clubAppearances, 0);
});

test("BSD fixtures stay ahead of verified fallbacks for the same match", () => {
  const fallback = getVerifiedBangladeshFinishedFixtures(seasonStart);
  const bsd = [{
    id: 999001,
    date: "2026-11-11T14:00:00.000Z",
    home: { name: "Bangladesh" },
    away: { name: "Sri Lanka" },
    home_score: 4,
    away_score: 0,
    status: "finished"
  }];
  const merged = mergeNationalFixtures(bsd, fallback);
  assert.equal(merged.length, 6);
  assert.equal(merged[0].id, 999001);
  assert.equal(
    merged.filter((fixture) => nationalFixtureMatchKey(fixture) === nationalFixtureMatchKey(bsd[0])).length,
    1
  );
});

test("archive listing merges Bangladesh ID, name and verified senior fixtures", () => {
  const source = readFileSync(new URL("../lib/match-archive.ts", import.meta.url), "utf8");
  assert.match(source, /getFinishedTeamFixturesByName/);
  assert.match(source, /getVerifiedBangladeshFinishedFixtures/);
  assert.match(source, /isVerifiedNationalFallbackFixture/);
});
