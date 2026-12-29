import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateDecimalOdds,
  aggregatePlayerMarkets,
  americanOddsToDecimal,
  playerNameMatches,
  preservePlayerOdds
} from "../lib/propline-odds.ts";

test("converts American odds to decimal prices", () => {
  assert.equal(americanOddsToDecimal(1150), 12.5);
  assert.equal(americanOddsToDecimal(-165), 1.61);
  assert.equal(americanOddsToDecimal(100), 2);
  assert.equal(americanOddsToDecimal(-100), 2);
  assert.equal(americanOddsToDecimal(12.5), 12.5);
  assert.equal(americanOddsToDecimal(0), null);
  assert.equal(americanOddsToDecimal("not-a-price"), null);
});

test("matches Hamza and Troy regardless of case, accents, or team suffix", () => {
  assert.equal(playerNameMatches("Hamza Choudhury (SHU)", ["hamza choudhury", "choudhury"]), true);
  assert.equal(playerNameMatches("HAMZA CHOUDHURY", ["hamza choudhury", "choudhury"]), true);
  assert.equal(playerNameMatches("Choudhury", ["hamza choudhury", "choudhury"]), true);
  assert.equal(playerNameMatches("Troy Parrott (BET)", ["troy parrott", "parrott"]), true);
  assert.equal(playerNameMatches("troy parrott", ["troy parrott", "parrott"]), true);
  assert.equal(playerNameMatches("Parrott", ["troy parrott", "parrott"]), true);
  assert.equal(playerNameMatches("Hámza Choudhury", ["hamza choudhury", "choudhury"]), true);
  assert.equal(playerNameMatches("Oliver McBurnie", ["hamza choudhury", "choudhury"]), false);
  assert.equal(playerNameMatches("Isco", ["troy parrott", "parrott"]), false);
});

test("aggregates each player market across bookmakers using average decimal odds", () => {
  const payload = {
    data: {
      bookmakers: [
        {
          key: "draftkings",
          markets: [
            {
              key: "anytime_goal_scorer",
              outcomes: [
                { name: "Yes", description: "Hamza Choudhury (SHU)", price: 1150 },
                { name: "Yes", description: "Oliver McBurnie", price: 250 }
              ]
            },
            {
              key: "first_goal_scorer",
              outcomes: [
                { name: "Hamza Choudhury (SHU)", description: "Hamza Choudhury (SHU)", price: 2500 }
              ]
            },
            {
              key: "player_cards",
              outcomes: [
                { name: "Yes", description: "Hamza Choudhury", price: -110 }
              ]
            },
            {
              key: "player_assists",
              outcomes: [
                { name: "Yes", description: "Hamza Choudhury", price: 400 },
                { name: "No", description: "Hamza Choudhury", price: -600 }
              ]
            }
          ]
        },
        {
          key: "fanduel",
          markets: [
            {
              key: "anytime_goal_scorer",
              outcomes: [
                { name: "Yes", description: "Hamza Choudhury", price: 1200 }
              ]
            },
            {
              key: "first_goal_scorer",
              outcomes: [
                { name: "Yes", description: "Hamza Choudhury", price: 2800 }
              ]
            },
            {
              key: "player_cards",
              outcomes: [
                { name: "To be booked", description: "Hamza Choudhury (SHU)", price: -105 }
              ]
            }
          ]
        },
        {
          key: "bet365",
          markets: [
            {
              key: "anytime_goal_scorer",
              outcomes: [
                { name: "Yes", description: "Someone Else", price: 150 }
              ]
            }
          ]
        }
      ]
    }
  };

  const aggregated = aggregatePlayerMarkets(payload, ["hamza choudhury", "choudhury"]);

  // 1150 -> 12.50, 1200 -> 13.00, average 12.75
  assert.deepEqual(aggregated.anytime_goalscorer, { price: 12.75, bookmaker_count: 2 });
  // 2500 -> 26.00, 2800 -> 29.00, average 27.50
  assert.deepEqual(aggregated.first_goalscorer, { price: 27.5, bookmaker_count: 2 });
  // -110 -> 1.91, -105 -> 1.95, average 1.93
  assert.deepEqual(aggregated.to_be_booked, { price: 1.93, bookmaker_count: 2 });
  // 400 -> 5.00 from one bookmaker; the No price is ignored
  assert.deepEqual(aggregated.player_to_assist, { price: 5, bookmaker_count: 1 });
});

test("averaging helper ignores invalid prices and rounds to 2 decimal places", () => {
  assert.deepEqual(aggregateDecimalOdds([12.5, 13, 0, -2]), { price: 12.75, bookmaker_count: 2 });
  assert.equal(aggregateDecimalOdds([]), null);
});

test("preserves valid stored player odds for the same fixture when a refresh finds nothing", () => {
  const previous = {
    event_id: "abc",
    sport_key: "soccer_championship",
    match: "Burnley vs Sheffield United",
    commence_time: "2027-01-01T17:30:00.000Z",
    updated_at: "2026-12-29T10:00:00.000Z",
    markets: {
      first_goalscorer: { price: 27.5, bookmaker_count: 2 },
      anytime_goalscorer: { price: 12.75, bookmaker_count: 2 },
      to_be_booked: { price: 1.93, bookmaker_count: 2 },
      player_to_assist: { price: 5, bookmaker_count: 1 }
    }
  };

  const preserved = preservePlayerOdds(previous, null, {
    commence_time: "2027-01-01T17:30:00+00:00",
    match: "Burnley vs Sheffield United"
  });

  assert.equal(preserved?.event_id, "abc");
  assert.equal(preserved?.markets.anytime_goalscorer.price, 12.75);
});
