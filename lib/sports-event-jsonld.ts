import { kickoffOf, teamNameOf } from "./match-record";
import { isCancelledFixture, isFinalFixture, normaliseFixtureStatus } from "./fixture-lifecycle";

type Stadium = {
  name: string;
  locality: string;
  country: string;
};

const HOME_STADIUMS: Record<string, Stadium> = {
  "sheffield united": { name: "Bramall Lane", locality: "Sheffield", country: "GB" },
  burnley: { name: "Turf Moor", locality: "Burnley", country: "GB" },
  "lincoln city": { name: "LNER Stadium", locality: "Lincoln", country: "GB" },
  "bristol city": { name: "Ashton Gate", locality: "Bristol", country: "GB" },
  wrexham: { name: "Racecourse Ground", locality: "Wrexham", country: "GB" },
  "preston north end": { name: "Deepdale", locality: "Preston", country: "GB" },
  "charlton athletic": { name: "The Valley", locality: "London", country: "GB" },
  watford: { name: "Vicarage Road", locality: "Watford", country: "GB" },
  "derby county": { name: "Pride Park Stadium", locality: "Derby", country: "GB" },
  middlesbrough: { name: "Riverside Stadium", locality: "Middlesbrough", country: "GB" },
  "west bromwich albion": { name: "The Hawthorns", locality: "West Bromwich", country: "GB" },
  "west brom": { name: "The Hawthorns", locality: "West Bromwich", country: "GB" },
  "leeds united": { name: "Elland Road", locality: "Leeds", country: "GB" },
  norwich: { name: "Carrow Road", locality: "Norwich", country: "GB" },
  "norwich city": { name: "Carrow Road", locality: "Norwich", country: "GB" },
  southampton: { name: "St Mary's Stadium", locality: "Southampton", country: "GB" },
  "west ham united": { name: "London Stadium", locality: "London", country: "GB" },
  bangladesh: { name: "National Stadium", locality: "Dhaka", country: "BD" },
  bhutan: { name: "Changlimithang Stadium", locality: "Thimphu", country: "BT" },
  pakistan: { name: "Jinnah Sports Stadium", locality: "Islamabad", country: "PK" }
};

function normaliseName(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

export function sportsEventStartDate(value: unknown): string | null {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

function venueFromFixture(fixture: any): Stadium | null {
  const venue = fixture?.venue ?? fixture?.stadium ?? fixture?.ground ?? null;
  const name = text(venue?.name ?? fixture?.venue_name ?? fixture?.stadium_name ?? (typeof venue === "string" ? venue : ""));
  const locality = text(venue?.city ?? venue?.address?.addressLocality ?? venue?.locality ?? fixture?.venue_city);
  const country = text(venue?.country ?? venue?.address?.addressCountry ?? fixture?.venue_country);
  if (!name) return null;
  return {
    name,
    locality: locality || text(fixture?.home_team?.name ?? fixture?.home_team_name) || "Unknown",
    country: country || "GB"
  };
}

export function sportsEventLocation(fixture: any, homeName: string): Record<string, unknown> {
  const stadium = venueFromFixture(fixture) ?? HOME_STADIUMS[normaliseName(homeName)] ?? {
    name: `${homeName} stadium`,
    locality: homeName,
    country: normaliseName(homeName) === "bangladesh" ? "BD" : "GB"
  };
  return {
    "@type": "Place",
    name: stadium.name,
    address: {
      "@type": "PostalAddress",
      addressLocality: stadium.locality,
      addressCountry: stadium.country
    }
  };
}

export function sportsEventOrganizer(competition: string, national: boolean): Record<string, string> {
  const value = competition.toLowerCase();
  if (/\bsaff\b/.test(value)) return { "@type": "Organization", name: "SAFF", url: "https://www.saffederation.org" };
  if (/\b(afc|asian cup|world cup)\b/.test(value) || national) {
    return { "@type": "Organization", name: "AFC", url: "https://www.the-afc.com" };
  }
  if (/\bfa cup\b/.test(value)) return { "@type": "Organization", name: "The FA", url: "https://www.thefa.com" };
  if (/\b(efl cup|carabao|league cup)\b/.test(value)) return { "@type": "Organization", name: "EFL", url: "https://www.efl.com" };
  if (/\bpremier league\b/.test(value)) return { "@type": "Organization", name: "Premier League", url: "https://www.premierleague.com" };
  return { "@type": "Organization", name: "EFL", url: "https://www.efl.com" };
}

function eventStatus(fixture: any, completed: boolean): string {
  const status = normaliseFixtureStatus(fixture);
  if (status === "postponed") return "https://schema.org/EventPostponed";
  if (isCancelledFixture(fixture) || status === "cancelled") return "https://schema.org/EventCancelled";
  if (completed || isFinalFixture(fixture)) return "https://schema.org/EventCompleted";
  return "https://schema.org/EventScheduled";
}

export function buildSportsEventJsonLd(options: {
  fixture?: any;
  homeName: string;
  awayName: string;
  kickoffAt: string;
  competition?: string;
  url?: string;
  completed?: boolean;
  national?: boolean;
}): Record<string, unknown> | null {
  const startDate = sportsEventStartDate(options.kickoffAt);
  if (!startDate || !options.homeName || !options.awayName) return null;
  const competition = text(options.competition);
  const national = options.national === true;
  const verb = options.completed ? "played" : "play";
  const description = competition
    ? `${options.homeName} ${verb} ${options.awayName} in the ${competition}.`
    : `${options.homeName} ${verb} ${options.awayName}.`;
  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: `${options.homeName} vs ${options.awayName}`,
    description,
    startDate,
    eventStatus: eventStatus(options.fixture, options.completed === true),
    sport: "Football",
    ...(options.url ? { url: options.url } : {}),
    location: sportsEventLocation(options.fixture, options.homeName),
    organizer: sportsEventOrganizer(competition, national),
    homeTeam: { "@type": "SportsTeam", name: options.homeName },
    awayTeam: { "@type": "SportsTeam", name: options.awayName }
  };
}

export function buildFixtureSportsEventJsonLd(fixture: any, competition = ""): Record<string, unknown> | null {
  const homeName = teamNameOf(fixture, "home");
  const awayName = teamNameOf(fixture, "away");
  const kickoffAt = kickoffOf(fixture);
  if (!homeName || !awayName || !kickoffAt) return null;
  return buildSportsEventJsonLd({
    fixture,
    homeName,
    awayName,
    kickoffAt,
    competition: competition || text(fixture?.competition ?? fixture?.league_name ?? fixture?.league?.name),
    national: fixture?.tracked_team_type === "national"
  });
}
