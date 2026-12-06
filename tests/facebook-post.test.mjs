import test from "node:test";
import assert from "node:assert/strict";
import { buildHamzaFacebookPost, isNewConfirmedFixture } from "../lib/facebook-post.ts";

const previous = {
  id: 214197,
  date: "2026-12-02T19:00:00Z",
  status: "finished",
  home_score: 0,
  away_score: 0
};

test("a new final fixture replaces the prior result and is eligible to post", () => {
  const next = {
    id: 214198,
    date: "2026-12-04T20:00:00Z",
    status: "finished",
    home_score: 1,
    away_score: 1
  };
  assert.equal(isNewConfirmedFixture(previous, next), true);
});

test("the same final fixture is not posted again during routine refreshes", () => {
  const same = { ...previous, home_score: 2, away_score: 1 };
  assert.equal(isNewConfirmedFixture(previous, same), false);
});

test("a postponed fixture with the same provider ID but a changed kickoff is a new fixture instance", () => {
  const rearranged = { ...previous, date: "2026-12-09T19:00:00Z", home_score: 1, away_score: 0 };
  assert.equal(isNewConfirmedFixture(previous, rearranged), true);
});

test("initial page population does not back-post an existing historical result", () => {
  const current = { ...previous, home_score: 1, away_score: 0 };
  assert.equal(isNewConfirmedFixture(null, current), false);
});

test("live or scoreless fixtures are never eligible to post", () => {
  assert.equal(isNewConfirmedFixture(previous, { ...previous, status: "2nd_half", home_score: 1, away_score: 0 }), false);
  assert.equal(isNewConfirmedFixture(previous, { ...previous, status: "finished", home_score: null, away_score: null }), false);
});

test("the Facebook post contains the final score, appearance, goals, assists and site link", () => {
  const fixture = {
    id: 214198,
    date: "2026-12-04T20:00:00Z",
    status: "finished",
    home: { name: "Sheffield United" },
    away: { name: "West Ham United" },
    home_score: 1,
    away_score: 1,
    player_status: {
      played: true,
      type: "played",
      appearance: { started: true, minutes: 97 }
    },
    incidents: [
      { type: "goal", player_id: 6135, assist_id: 1001, is_own_goal: false },
      { type: "goal", player_id: 1002, assist_id: 6135, is_own_goal: false }
    ]
  };

  const post = buildHamzaFacebookPost(fixture, 6135);
  assert.match(post.message, /FULL TIME/);
  assert.match(post.message, /Sheffield United 1–1 West Ham United/);
  assert.match(post.message, /Hamza Choudhury started and played 97 minutes\./);
  assert.match(post.message, /Goals: 1 \| Assists: 1/);
  assert.equal(post.link, "https://www.didhamzaplay.com/");
});

test("the appearance is described correctly when Hamza was an unused substitute", () => {
  const fixture = {
    id: 214198,
    date: "2026-12-04T20:00:00Z",
    status: "finished",
    home: { name: "Sheffield United" },
    away: { name: "West Ham United" },
    home_score: 0,
    away_score: 0,
    player_status: {
      played: false,
      type: "unused_substitute",
      appearance: { minutes: null, started: false }
    }
  };
  const post = buildHamzaFacebookPost(fixture, 6135);
  assert.match(post.message, /Hamza Choudhury was an unused substitute\./);
});
