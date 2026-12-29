import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  applyTroyFixtureOverride,
  isPlaceholderKickoff,
  isTroyKickoffConfirmed
} from "../lib/troy-fixture-overrides.ts";

test("Troy refresh stores a longer upcoming window than the homepage default of 6", () => {
  const refresh = readFileSync(new URL("../lib/troy-refresh.ts", import.meta.url), "utf8");
  const bsd = readFileSync(new URL("../lib/bsd.ts", import.meta.url), "utf8");
  assert.match(refresh, /upcomingLimit: 40/);
  assert.match(refresh, /upcomingHorizonDays: 180/);
  assert.doesNotMatch(refresh, /\.slice\(0, 12\)/);
  assert.match(bsd, /upcomingLimit = Number\.isFinite\(options\.upcomingLimit\)/);
});

test("Deportivo override moves the fixture to 16 January 2027 17:30 Irish time", () => {
  const overridden = applyTroyFixtureOverride({
    id: 215717,
    date: "2027-01-17T19:00:00+00:00",
    home: { name: "Real Betis" },
    away: { name: "Deportivo de A Coruña" }
  });
  assert.equal(overridden.date, "2027-01-16T17:30:00.000Z");
  assert.equal(overridden.kickoff_confirmed, true);
});

test("placeholder and editorial TBC kick-offs stay unconfirmed", () => {
  assert.equal(isPlaceholderKickoff("2027-01-24T00:00:00.000Z"), true);
  assert.equal(isPlaceholderKickoff("2027-01-24T23:00:00.000Z"), true);
  const madrid = applyTroyFixtureOverride({
    id: 215726,
    date: "2027-01-24T19:00:00+00:00",
    home: { name: "Real Madrid" },
    away: { name: "Real Betis" }
  });
  assert.equal(isTroyKickoffConfirmed(madrid), false);
  const elche = applyTroyFixtureOverride({
    id: 1,
    date: "2027-01-31T19:00:00+00:00",
    home: { name: "Real Betis" },
    away: { name: "Elche" }
  });
  assert.equal(isTroyKickoffConfirmed(elche), false);
});
