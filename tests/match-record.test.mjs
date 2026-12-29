import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMatchRecord,
  buildSeasonStats,
  hasEnoughMatchData,
  isClubFriendlyMatch,
  matchPageHeading,
  matchScoreline,
  matchSlug,
  neighboringMatches,
  relatedMatches
} from "../lib/match-record.ts";
import { getSiteUrl } from "../lib/site.ts";
import { visitorLineupReason, WAITING_FOR_OFFICIAL_LINEUP } from "../lib/lineup-copy.ts";

const lastFixture = {
  id: 214246,
  status: "finished",
  kickoff_at: "2026-12-26T15:00:00.000Z",
  home: { name: "Sheffield United" },
  away: { name: "Middlesbrough" },
  home_score: 1,
  away_score: 0,
  league_name: "Championship",
  tracked_team_type: "club",
  player_status: {
    played: true,
    appearance: {
      started: true,
      minutes: 90,
      summary: "Started. Played 90 mins."
    }
  },
  incidents: [
    {
      type: "goal",
      minute: 18,
      player_id: 99,
      player_name: "Díaz",
      assist_id: 88,
      assist_name: "Ayew",
      is_home: true
    }
  ]
};

test("canonical site URL stays on the public domain", () => {
  assert.equal(getSiteUrl(), "https://www.didhamzaplay.com");
});

test("builds a permanent match record from the cached last fixture", () => {
  const record = buildMatchRecord({
    fixture: lastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(record);
  assert.equal(record.slug, "2026-12-26-sheffield-united-vs-middlesbrough-214246");
  assert.equal(record.played, true);
  assert.equal(record.minutes, 90);
  assert.match(record.summary, /Hamza Choudhury started and played 90 minutes/);
  assert.equal(hasEnoughMatchData(record), true);
});

test("skips match pages that have no appearance data", () => {
  const record = buildMatchRecord({
    fixture: {
      id: 1,
      status: "finished",
      kickoff_at: "2026-12-01T15:00:00.000Z",
      home: { name: "Sheffield United" },
      away: { name: "Burnley" },
      home_score: 0,
      away_score: 0
    },
    playerId: 6135
  });
  assert.equal(record, null);
});

test("season stats count appearances and minutes from stored matches", () => {
  const record = buildMatchRecord({
    fixture: lastFixture,
    playerId: 6135
  });
  const stats = buildSeasonStats(record ? [record] : [], new Date("2026-12-29T00:00:00.000Z"));
  assert.equal(stats.seasonLabel, "2026/27");
  assert.equal(stats.appearances, 1);
  assert.equal(stats.starts, 1);
  assert.equal(stats.minutes, 90);
});

test("unused substitutes and players left out of the squad still get match records", () => {
  const unused = buildMatchRecord({
    fixture: {
      id: 214200,
      status: "finished",
      kickoff_at: "2026-12-18T20:00:00.000Z",
      home: { name: "West Bromwich Albion" },
      away: { name: "Sheffield United" },
      home_score: 2,
      away_score: 0,
      league_name: "Championship"
    },
    playerId: 6135,
    playerName: "Hamza Choudhury",
    lineups: {
      lineups: [
        {
          starting_xi: [{ player: { id: 1 } }],
          substitutes: [{ player: { id: 6135 }, is_substitute: true }]
        }
      ]
    },
    incidents: []
  });
  assert.ok(unused);
  assert.equal(unused.played, false);
  assert.equal(unused.appearanceSummary, "Unused substitute");

  const omitted = buildMatchRecord({
    fixture: {
      id: 214201,
      status: "finished",
      kickoff_at: "2026-08-15T14:00:00.000Z",
      home: { name: "Sheffield United" },
      away: { name: "Birmingham City" },
      home_score: 0,
      away_score: 0,
      league_name: "Championship"
    },
    playerId: 6135,
    playerName: "Hamza Choudhury",
    lineups: {
      lineups: [
        {
          starting_xi: [{ player: { id: 22 } }],
          substitutes: [{ player: { id: 23 } }]
        }
      ]
    },
    incidents: []
  });
  assert.ok(omitted);
  assert.equal(omitted.played, false);
  assert.equal(omitted.appearanceSummary, "Not in the squad");
});

test("derives full-match minutes when a starter is not substituted", () => {
  const record = buildMatchRecord({
    fixture: {
      id: 214198,
      status: "finished",
      kickoff_at: "2026-12-04T20:00:00.000Z",
      home: { name: "Sheffield United" },
      away: { name: "West Ham United" },
      home_score: 1,
      away_score: 1,
      league_name: "Championship"
    },
    playerId: 6135,
    playerName: "Hamza Choudhury",
    lineups: {
      lineups: [
        {
          starting_xi: [{ player: { id: 6135 }, is_starter: true }],
          substitutes: [{ player: { id: 9 } }]
        }
      ]
    },
    incidents: []
  });
  assert.ok(record);
  assert.equal(record.minutes, 90);
  assert.equal(record.appearanceSummary, "Started · 90 mins");
});

test("derives substitute minutes from the entry minute", () => {
  const record = buildMatchRecord({
    fixture: {
      id: 214199,
      status: "finished",
      kickoff_at: "2026-12-12T15:00:00.000Z",
      home: { name: "Sheffield United" },
      away: { name: "Burnley" },
      home_score: 3,
      away_score: 0
    },
    playerId: 6135,
    playerName: "Hamza Choudhury",
    lineups: {
      lineups: [
        {
          starting_xi: [{ player: { id: 1 } }],
          substitutes: [{ player: { id: 6135 }, is_substitute: true }]
        }
      ]
    },
    incidents: [
      {
        type: "substitution",
        minute: 72,
        player_in_id: 6135,
        player_in_name: "Hamza Choudhury",
        player_out_id: 1,
        player_out_name: "Other Player"
      }
    ]
  });
  assert.ok(record);
  assert.equal(record.played, true);
  assert.equal(record.minutes, 18);
  assert.equal(record.appearanceSummary, "Came off the bench · 18 mins");
});

test("club friendlies are excluded while official and international matches stay eligible", () => {
  assert.equal(isClubFriendlyMatch({
    competition: "Club Friendlies",
    home: { name: "VfL Bochum 1848" },
    away: { name: "Sheffield United" },
    tracked_team_type: "club"
  }), true);
  assert.equal(isClubFriendlyMatch({
    competition: "Championship",
    home: { name: "Sheffield United" },
    away: { name: "Middlesbrough" },
    tracked_team_type: "club"
  }), false);
  assert.equal(isClubFriendlyMatch({
    competition: "International Friendly",
    home: { name: "Bangladesh" },
    away: { name: "San Marino" },
    tracked_team_type: "national"
  }), false);
  assert.equal(buildMatchRecord({
    fixture: {
      id: 219548,
      status: "finished",
      kickoff_at: "2026-08-01T14:00:00.000Z",
      home: { name: "VfL Bochum 1848" },
      away: { name: "Sheffield United" },
      home_score: 0,
      away_score: 0,
      league_name: "Club Friendlies",
      player_status: { played: false, appearance: { started: false, summary: "Not in the squad." } }
    },
    playerId: 6135
  }), null);
});

test("match slugs stay unique and readable", () => {
  assert.equal(
    matchSlug({
      kickoffAt: "2026-12-26T15:00:00.000Z",
      homeName: "Sheffield United",
      awayName: "Middlesbrough",
      fixtureId: 214246
    }),
    "2026-12-26-sheffield-united-vs-middlesbrough-214246"
  );
});

test("match page headings include the scoreline", () => {
  const record = buildMatchRecord({
    fixture: lastFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury"
  });
  assert.ok(record);
  assert.equal(matchScoreline(record), "Sheffield United 1–0 Middlesbrough");
  assert.equal(
    matchPageHeading(record),
    "Did Hamza Choudhury play? Sheffield United 1–0 Middlesbrough"
  );
});

test("previous and next match links follow kickoff order", () => {
  const newer = buildMatchRecord({ fixture: lastFixture, playerId: 6135 });
  const older = buildMatchRecord({
    fixture: {
      ...lastFixture,
      id: 214236,
      kickoff_at: "2026-12-18T20:00:00.000Z",
      home: { name: "West Bromwich Albion" },
      away: { name: "Sheffield United" },
      home_score: 2,
      away_score: 0
    },
    playerId: 6135
  });
  const oldest = buildMatchRecord({
    fixture: {
      ...lastFixture,
      id: 214222,
      kickoff_at: "2026-12-12T15:00:00.000Z",
      home: { name: "Sheffield United" },
      away: { name: "Burnley" },
      home_score: 3,
      away_score: 0
    },
    playerId: 6135
  });
  assert.ok(newer && older && oldest);
  const neighbors = neighboringMatches([newer, older, oldest], older.slug);
  assert.equal(neighbors.previous?.slug, oldest.slug);
  assert.equal(neighbors.next?.slug, newer.slug);
  const related = relatedMatches([newer, older, oldest], older.slug ? older : newer, 3);
  assert.equal(related.some((match) => match.slug === older.slug), false);
});

test("visitor lineup copy hides raw BSD diagnostic text", () => {
  assert.equal(
    visitorLineupReason(
      "BSD marked the lineup confirmed, but the team sheet failed completeness or freshness checks. Waiting for a complete official team sheet."
    ),
    WAITING_FOR_OFFICIAL_LINEUP
  );
  assert.equal(WAITING_FOR_OFFICIAL_LINEUP, "Waiting for the official line-up.");
});
