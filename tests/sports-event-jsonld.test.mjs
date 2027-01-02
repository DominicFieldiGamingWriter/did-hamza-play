import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildFixtureSportsEventJsonLd,
  buildSportsEventJsonLd,
  sportsEventStartDate
} from "../lib/sports-event-jsonld.ts";

test("SportsEvent JSON-LD includes location, organizer, description and an offset startDate", () => {
  const event = buildSportsEventJsonLd({
    homeName: "Burnley",
    awayName: "Sheffield United",
    kickoffAt: "2027-01-01T17:30:00.000Z",
    competition: "Championship",
    url: "https://www.didhamzaplay.com/matches/example",
    completed: true
  });
  assert.equal(event.startDate, "2027-01-01T17:30:00.000Z");
  assert.match(event.startDate, /(?:Z|[+-]\d{2}:\d{2})$/);
  assert.equal(event.location["@type"], "Place");
  assert.equal(event.location.name, "Turf Moor");
  assert.equal(event.location.address.addressLocality, "Burnley");
  assert.equal(event.location.address.addressCountry, "GB");
  assert.equal(event.organizer.name, "EFL");
  assert.equal(event.organizer.url, "https://www.efl.com");
  assert.equal(event.description, "Burnley played Sheffield United in the Championship.");
  assert.equal(event.homeTeam.name, "Burnley");
  assert.equal(event.awayTeam.name, "Sheffield United");
  assert.equal(event.eventStatus, "https://schema.org/EventCompleted");
});

test("fixture venue data wins over the home team stadium fallback", () => {
  const event = buildFixtureSportsEventJsonLd({
    home_team_name: "Sheffield United",
    away_team_name: "Lincoln City",
    date: "2027-01-09T15:00:00.000Z",
    competition: "FA Cup",
    venue: { name: "Bramall Lane", city: "Sheffield", country: "GB" }
  }, "FA Cup");
  assert.equal(event.location.name, "Bramall Lane");
  assert.equal(event.organizer.name, "The FA");
  assert.equal(event.eventStatus, "https://schema.org/EventScheduled");
  assert.equal(sportsEventStartDate("2027-01-09T15:00:00+00:00"), "2027-01-09T15:00:00.000Z");
});

test("Bangladesh fixtures use AFC or SAFF as the organizer", () => {
  const saff = buildSportsEventJsonLd({
    homeName: "Bangladesh",
    awayName: "Pakistan",
    kickoffAt: "2026-11-14T14:30:00.000Z",
    competition: "SAFF Championship",
    national: true
  });
  const afc = buildSportsEventJsonLd({
    homeName: "Bangladesh",
    awayName: "Bhutan",
    kickoffAt: "2026-11-05T14:00:00.000Z",
    competition: "AFC Asian Cup qualification",
    national: true
  });
  assert.equal(saff.organizer.name, "SAFF");
  assert.equal(afc.organizer.name, "AFC");
  assert.equal(saff.location.address.addressCountry, "BD");
});

test("homepage and match pages emit SportsEvent JSON-LD without changing visible copy", () => {
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const match = readFileSync(new URL("../app/matches/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(home, /buildFixtureSportsEventJsonLd/);
  assert.match(home, /listedUpcomingFixtures\.map/);
  assert.match(match, /buildSportsEventJsonLd/);
  assert.match(match, /<h1>\{heading\}<\/h1>/);
});
