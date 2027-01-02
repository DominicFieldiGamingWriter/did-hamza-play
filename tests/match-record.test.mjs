import test from "node:test";
import assert from "node:assert/strict";
import {
  assistIncidentBelongsToPlayer,
  buildMatchRecord,
  buildSeasonStats,
  goalIncidentBelongsToPlayer,
  hasEnoughMatchData,
  isClubFriendlyMatch,
  matchPageHeading,
  matchScoreline,
  matchSlug,
  preferNewerMatchRecord,
  uniqueMatches,
  neighboringMatches,
  relatedMatches,
  trackedPlayerNameMatches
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

const appearanceFixture = {
  id: 300001,
  status: "finished",
  kickoff_at: "2026-11-11T14:00:00.000Z",
  home: { name: "Bangladesh" },
  away: { name: "Sri Lanka" },
  home_score: 4,
  away_score: 0,
  league_name: "SAFF Championship",
  tracked_team_type: "national",
  player_status: {
    played: true,
    appearance: {
      started: true,
      minutes: 90,
      summary: "Started. Played 90 mins."
    }
  }
};

function recordFromIncidents(incidents) {
  return buildMatchRecord({
    fixture: appearanceFixture,
    playerId: 6135,
    playerName: "Hamza Choudhury",
    incidents
  });
}

test("counts Hamza goals and assists from ids or missing-id name matches", () => {
  assert.equal(trackedPlayerNameMatches("Hamza Choudhury", "HAMZA CHOUDHURY"), true);
  assert.equal(trackedPlayerNameMatches("Hamza Choudhury", "Hamza Choúdhury"), true);
  assert.equal(trackedPlayerNameMatches("Hamza Choudhury", "H. Choudhury"), true);
  assert.equal(trackedPlayerNameMatches("Hamza Choudhury", "H Choudhury"), true);
  assert.equal(trackedPlayerNameMatches("Hamza Choudhury", "R. Choudhury"), false);
  assert.equal(trackedPlayerNameMatches("Hamza Choudhury", "H. Burrows"), false);

  assert.equal(goalIncidentBelongsToPlayer(6135, "Hamza Choudhury", {
    player_id: 6135,
    player_name: "Someone Else"
  }), true);
  assert.equal(assistIncidentBelongsToPlayer(6135, "Hamza Choudhury", {
    assist_name: "H. Choudhury"
  }), true);
  assert.equal(assistIncidentBelongsToPlayer(6135, "Hamza Choudhury", {
    assist_id: 99,
    assist_name: "H. Choudhury"
  }), false);

  const idGoal = recordFromIncidents([
    { type: "goal", minute: 45, player_id: 6135, player_name: "Hamza Choudhury" }
  ]);
  assert.equal(idGoal?.goals, 1);
  assert.equal(idGoal?.assists, 0);

  const namedGoal = recordFromIncidents([
    { type: "goal", minute: 45, player_name: "H. Choudhury" }
  ]);
  assert.equal(namedGoal?.goals, 1);

  const accentAssist = recordFromIncidents([
    { type: "goal", minute: 9, player_name: "S. Shome", assist_name: "Hamza Choúdhury" }
  ]);
  assert.equal(accentAssist?.assists, 1);

  const abbreviatedAssist = recordFromIncidents([
    { type: "goal", minute: 9, player_name: "S. Shome", assist: "H. Choudhury" }
  ]);
  assert.equal(abbreviatedAssist?.assists, 1);

  const mixedAssists = recordFromIncidents([
    { type: "goal", minute: 10, player_name: "A. Player", assist_id: 6135, assist_name: "Hamza Choudhury" },
    { type: "goal", minute: 20, player_name: "B. Player", assist_name: "H. Choudhury" }
  ]);
  assert.equal(mixedAssists?.assists, 2);

  const otherAssist = recordFromIncidents([
    { type: "goal", minute: 9, player_name: "S. Shome", assist_name: "H. Burrows" }
  ]);
  assert.equal(otherAssist?.assists, 0);

  const otherChoudhury = recordFromIncidents([
    { type: "goal", minute: 9, player_name: "S. Shome", assist_name: "R. Choudhury" }
  ]);
  assert.equal(otherChoudhury?.assists, 0);

  const stats = buildSeasonStats(
    [mixedAssists, namedGoal].filter(Boolean),
    new Date("2026-12-29T00:00:00.000Z")
  );
  assert.equal(stats.goals, 1);
  assert.equal(stats.assists, 2);
});

test("archive merge keeps the newer record for the same fixture ID", () => {
  const older = buildMatchRecord({ fixture: lastFixture, playerId: 6135 });
  const newer = buildMatchRecord({ fixture: lastFixture, playerId: 6135 });
  assert.ok(older && newer);
  const merged = uniqueMatches([
    { ...older, archivedAt: "2026-12-26T18:00:00.000Z", minutes: 70 },
    { ...newer, archivedAt: "2026-12-26T19:00:00.000Z", minutes: 90 }
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].minutes, 90);
  assert.equal(preferNewerMatchRecord(
    { ...older, archivedAt: "2026-12-26T19:00:00.000Z" },
    { ...newer, archivedAt: "2026-12-26T18:00:00.000Z", minutes: 12 }
  ).archivedAt, "2026-12-26T19:00:00.000Z");
});
test("extra time and penalties are not archived", () => {
  assert.equal(buildMatchRecord({
    fixture: { ...lastFixture, status: "extra_time", period: "FT" },
    playerId: 6135
  }), null);
  assert.equal(buildMatchRecord({
    fixture: { ...lastFixture, status: "penalty_shootout" },
    playerId: 6135
  }), null);
  assert.ok(buildMatchRecord({
    fixture: { ...lastFixture, status: "after_extra_time", period: "AET" },
    playerId: 6135
  }));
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
