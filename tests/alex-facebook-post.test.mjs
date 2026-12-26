import test from "node:test";
import assert from "node:assert/strict";
import { buildAlexFacebookPost } from "../lib/alex-facebook-post.ts";

const base = {
  canonical_key: "wta|2027|2027-01-10|singles|example",
  category: "singles",
  state: "completed",
  tournament_name: "Australian Open",
  round_name: "R32",
  played_at: "2027-01-10T08:00:00Z",
  opponent_name: "Example Opponent",
  eala_won: true,
  score: "6-3 6-4"
};

function post(overrides = {}) {
  const result = buildAlexFacebookPost({ ...base, ...overrides });
  assert.ok(result);
  assert.match(result.message, /https:\/\/didalexwin\.com/);
  assert.doesNotMatch(result.message, /#/);
  const expectedImage = ({ ...base, ...overrides }).eala_won
    ? "https://didalexwin.com/happy-alex.png"
    : "https://didalexwin.com/sad-alex.png";
  assert.equal(result.imageUrl, expectedImage);
  return result;
}

test("straight-sets win uses the approved win template and Eala-oriented score", () => {
  const result = post();
  assert.equal(result.kind, "win_straight_sets");
  assert.match(result.message, /Alex Eala gets the win!/);
  assert.match(result.message, /defeated Example Opponent 2-0/);
  assert.match(result.message, /Final score: 6-3 6-4/);
});

test("three-set win uses the approved three-set template", () => {
  const result = post({ score: "7-5 3-6 6-4" });
  assert.equal(result.kind, "win_three_sets");
  assert.match(result.message, /wins a three-set battle/);
  assert.match(result.message, /defeated Example Opponent 2-1/);
});

test("straight-sets loss reverses the feed score into Eala's perspective", () => {
  const result = post({ eala_won: false, score: "6-3 6-0" });
  assert.equal(result.kind, "loss_straight_sets");
  assert.match(result.message, /Alex Eala defeated at Australian Open/);
  assert.match(result.message, /lost to Example Opponent 0-2/);
  assert.match(result.message, /Final score: 3-6 0-6/);
});

test("three-set loss uses the approved three-set loss wording", () => {
  const result = post({ eala_won: false, score: "6-4 3-6 6-2" });
  assert.equal(result.kind, "loss_three_sets");
  assert.match(result.message, /falls in a three-set match/);
  assert.match(result.message, /lost to Example Opponent 1-2/);
});

test("an opponent retirement uses the retirement-win template", () => {
  const result = post({ score: "1-6 7-6(6) 3-2", reason_code: "R" });
  assert.equal(result.kind, "opponent_retired");
  assert.match(result.message, /awarded the win after Example Opponent retired/);
  assert.match(result.message, /Score at retirement:/);
});

test("Alex retirement uses the retirement-loss template", () => {
  const result = post({ eala_won: false, score: "6-2 2-1", reason_code: "R" });
  assert.equal(result.kind, "alex_retired");
  assert.match(result.message, /Alex Eala retires from her match/);
  assert.match(result.message, /Example Opponent awarded the win/);
});

test("a win by walkover is posted even without a numeric score", () => {
  const result = post({ score: "W/O", reason_code: "WO" });
  assert.equal(result.kind, "win_walkover");
  assert.match(result.message, /advances by walkover/);
  assert.match(result.message, /did not play their scheduled match/);
});

test("a loss by walkover has the approved opponent-advances wording", () => {
  const result = post({ eala_won: false, score: "W/O", reason_code: "WO" });
  assert.equal(result.kind, "loss_walkover");
  assert.match(result.message, /match at Australian Open will not take place/);
  assert.match(result.message, /advances to the round of 32/);
});

test("winning a final uses the champion template", () => {
  const result = post({ round_name: "F" });
  assert.equal(result.kind, "tournament_champion");
  assert.match(result.message, /ALEX EALA IS CHAMPION!/);
  assert.match(result.message, /has won Australian Open/);
});

test("a default is reported as an awarded victory only when the match is completed", () => {
  const result = post({ reason_code: "D" });
  assert.equal(result.kind, "win_default");
  assert.match(result.message, /awarded the win/);
});

test("incomplete, non-singles and bye rows never create posts", () => {
  assert.equal(buildAlexFacebookPost({ ...base, state: "scheduled" }), null);
  assert.equal(buildAlexFacebookPost({ ...base, category: "doubles" }), null);
  assert.equal(buildAlexFacebookPost({ ...base, eala_won: null }), null);
  assert.equal(buildAlexFacebookPost({ ...base, score: "" }), null);
});
