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

test("missing club and centralised tournament venues use the confirmed grounds", () => {
  const cases = [
    ["Mansfield Town", "Sheffield United", 212746, "Field Mill", "Mansfield", "GB"],
    ["Swansea City", "Sheffield United", 213994, "Swansea.com Stadium", "Swansea", "GB"],
    ["Blackburn Rovers", "Sheffield United", 587802, "Ewood Park", "Blackburn", "GB"],
    ["Cardiff City", "Sheffield United", 214005, "Cardiff City Stadium", "Cardiff", "GB"],
    ["Fleetwood Town", "Sheffield United", 601550, "Highbury Stadium", "Fleetwood", "GB"],
    ["Stoke City", "Sheffield United", 214061, "bet365 Stadium", "Stoke-on-Trent", "GB"],
    ["Portsmouth", "Sheffield United", 214092, "Fratton Park", "Portsmouth", "GB"],
    ["Queens Park Rangers", "Sheffield United", 214184, "Loftus Road", "London", "GB"],
    ["Millwall", "Sheffield United", 214204, "The Den", "London", "GB"]
  ];
  for (const [homeName, awayName, fixtureId, name, locality, country] of cases) {
    const event = buildSportsEventJsonLd({
      fixture: { id: fixtureId },
      homeName,
      awayName,
      kickoffAt: "2026-08-09T14:00:00.000Z",
      competition: "Championship",
      completed: true
    });
    assert.equal(event.location.name, name);
    assert.equal(event.location.address.addressLocality, locality);
    assert.equal(event.location.address.addressCountry, country);
  }

  for (const fixtureId of [5035643, 5035647, 5035651]) {
    const event = buildSportsEventJsonLd({
      fixture: { id: fixtureId },
      homeName: "Indonesia",
      awayName: "Bangladesh",
      kickoffAt: "2026-10-01T12:30:00.000Z",
      competition: "FIFA ASEAN Cup Division 1",
      completed: true,
      national: true
    });
    assert.equal(event.location.name, "Gelora Bung Karno Stadium");
    assert.equal(event.location.address.addressLocality, "Jakarta");
    assert.equal(event.location.address.addressCountry, "ID");
    assert.equal(event.organizer.name, "FIFA");
    assert.equal(event.organizer.url, "https://www.fifa.com");
  }

  const bhutan = buildSportsEventJsonLd({
    fixture: { id: 5109327 },
    homeName: "Bhutan",
    awayName: "Bangladesh",
    kickoffAt: "2026-11-05T14:00:00.000Z",
    competition: "SAFF Championship",
    completed: true,
    national: true
  });
  assert.equal(bhutan.location.name, "National Stadium");
  assert.equal(bhutan.location.address.addressLocality, "Dhaka");
  assert.equal(bhutan.location.address.addressCountry, "BD");
});

test("an unknown international venue is not defaulted to Great Britain", () => {
  const event = buildSportsEventJsonLd({
    homeName: "Nepal",
    awayName: "Bangladesh",
    kickoffAt: "2026-12-01T12:00:00.000Z",
    competition: "Friendly",
    national: true
  });
  assert.equal(event.location.name, "Venue to be confirmed");
  assert.notEqual(event.location.address.addressCountry, "GB");
});

test("homepage and match pages emit SportsEvent JSON-LD without changing visible copy", () => {
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  const match = readFileSync(new URL("../app/matches/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(home, /buildFixtureSportsEventJsonLd/);
  assert.match(home, /league_id \?\? fixture\?\.league\?\.id\) === 39\) return "FA Cup"/);
  assert.match(home, /listedUpcomingFixtures\.map/);
  assert.match(match, /buildSportsEventJsonLd/);
  assert.match(match, /<h1>\{heading\}<\/h1>/);
});
