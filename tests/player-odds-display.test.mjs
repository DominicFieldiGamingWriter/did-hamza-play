import test from "node:test";
import assert from "node:assert/strict";
import {
  formatHomepagePlayerOddsPrice,
  homepagePlayerOddsSubtitle,
  homepagePlayerOddsTiles
} from "../lib/player-odds-display.ts";

const storedOdds = {
  match: "Burnley vs Sheffield United",
  commence_time: "2027-01-01T17:30:00Z",
  markets: {
    first_goalscorer: { price: 27.5, bookmaker_count: 2 },
    anytime_goalscorer: { price: 11, bookmaker_count: 3 },
    to_be_booked: { price: 4.2, bookmaker_count: 1 },
    player_to_assist: { price: 8, bookmaker_count: 1 }
  }
};

const nextFixture = {
  match: "Burnley vs Sheffield United",
  commence_time: "2027-01-01T17:30:00+00:00"
};

test("formats available player odds to two decimal places", () => {
  assert.equal(formatHomepagePlayerOddsPrice({ price: 27.5 }), "27.50");
  assert.equal(formatHomepagePlayerOddsPrice({ price: 11 }), "11.00");
  assert.equal(formatHomepagePlayerOddsPrice({ price: 4.2 }), "4.20");
  assert.equal(formatHomepagePlayerOddsPrice(8), "8.00");
});

test("returns N/A for missing or invalid player odds prices", () => {
  assert.equal(formatHomepagePlayerOddsPrice(null), "N/A");
  assert.equal(formatHomepagePlayerOddsPrice({ price: null }), "N/A");
  assert.equal(formatHomepagePlayerOddsPrice({ price: 1 }), "N/A");
  assert.equal(formatHomepagePlayerOddsPrice({}), "N/A");
});

test("keeps all four homepage tiles and fills missing markets with N/A", () => {
  const tiles = homepagePlayerOddsTiles({
    ...storedOdds,
    markets: {
      first_goalscorer: { price: 27.5, bookmaker_count: 2 },
      anytime_goalscorer: null,
      to_be_booked: { price: 4.2, bookmaker_count: 1 }
    }
  }, nextFixture);

  assert.deepEqual(tiles.map((tile) => tile.label), [
    "First goalscorer",
    "Anytime goalscorer",
    "To be booked",
    "To assist"
  ]);
  assert.deepEqual(tiles.map((tile) => tile.price), ["27.50", "N/A", "4.20", "N/A"]);
});

test("shows N/A in every tile when no player odds are stored", () => {
  const tiles = homepagePlayerOddsTiles(null, nextFixture);
  assert.equal(tiles.length, 4);
  assert.deepEqual(tiles.map((tile) => tile.price), ["N/A", "N/A", "N/A", "N/A"]);
});

test("does not show stored player odds for a different next fixture", () => {
  const tiles = homepagePlayerOddsTiles(storedOdds, {
    match: "Sheffield United vs Lincoln City",
    commence_time: "2027-01-09T15:00:00Z"
  });
  assert.deepEqual(tiles.map((tile) => tile.price), ["N/A", "N/A", "N/A", "N/A"]);
});

test("falls back to the player name when no next fixture is present", () => {
  assert.equal(
    homepagePlayerOddsSubtitle("Burnley vs Sheffield United"),
    "Burnley vs Sheffield United · Hamza Choudhury"
  );
  assert.equal(homepagePlayerOddsSubtitle(""), "Hamza Choudhury");
  assert.equal(homepagePlayerOddsSubtitle(null), "Hamza Choudhury");
});
