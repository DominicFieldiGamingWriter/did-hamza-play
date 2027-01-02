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
  pakistan: { name: "Jinnah Sports Stadium", locality: "Islamabad", country: "PK" },
  "mansfield town": { name: "Field Mill", locality: "Mansfield", country: "GB" },
  "swansea city": { name: "Swansea.com Stadium", locality: "Swansea", country: "GB" },
  "blackburn rovers": { name: "Ewood Park", locality: "Blackburn", country: "GB" },
  "cardiff city": { name: "Cardiff City Stadium", locality: "Cardiff", country: "GB" },
  "fleetwood town": { name: "Highbury Stadium", locality: "Fleetwood", country: "GB" },
  "stoke city": { name: "bet365 Stadium", locality: "Stoke-on-Trent", country: "GB" },
  portsmouth: { name: "Fratton Park", locality: "Portsmouth", country: "GB" },
  "queens park rangers": { name: "Loftus Road", locality: "London", country: "GB" },
  millwall: { name: "The Den", locality: "London", country: "GB" },
  malaysia: { name: "Bukit Jalil National Stadium", locality: "Kuala Lumpur", country: "MY" },
  singapore: { name: "National Stadium", locality: "Singapore", country: "SG" },
  indonesia: { name: "Gelora Bung Karno Stadium", locality: "Jakarta", country: "ID" }
};

const FIXTURE_VENUES: Record<number, Stadium> = {
  5035643: { name: "Gelora Bung Karno Stadium", locality: "Jakarta", country: "ID" },
  5035647: { name: "Gelora Bung Karno Stadium", locality: "Jakarta", country: "ID" },
  5035651: { name: "Gelora Bung Karno Stadium", locality: "Jakarta", country: "ID" },
  5109327: { name: "National Stadium", locality: "Dhaka", country: "BD" }
};

const NATIONAL_COUNTRIES: Record<string, string> = {
  bangladesh: "BD",
  bhutan: "BT",
  pakistan: "PK",
  malaysia: "MY",
  singapore: "SG",
  indonesia: "ID",
  "sri lanka": "LK"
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
    locality: locality || "TBC",
    country: country || NATIONAL_COUNTRIES[normaliseName(fixture?.home_team?.name ?? fixture?.home_team_name ?? homeNameFromFixture(fixture))] || ""
  };
}

function homeNameFromFixture(fixture: any): string {
  return text(fixture?.home_team?.name ?? fixture?.home?.name ?? fixture?.home_team_name ?? fixture?.homeName);
}

function fixtureId(fixture: any): number {
  const id = Number(fixture?.id ?? fixture?.event_id ?? fixture?.fixtureId);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

function unknownVenue(homeName: string, national: boolean): Stadium {
  const country = NATIONAL_COUNTRIES[normaliseName(homeName)] ?? (national ? "" : "GB");
  return {
    name: "Venue to be confirmed",
    locality: "TBC",
    country: country || "TBC"
  };
}

export function sportsEventLocation(fixture: any, homeName: string, national = false): Record<string, unknown> {
  const override = FIXTURE_VENUES[fixtureId(fixture)];
  const stored = venueFromFixture(fixture);
  const stadium = override
    ?? (stored?.country ? stored : null)
    ?? HOME_STADIUMS[normaliseName(homeName)]
    ?? unknownVenue(homeName, national);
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
  if (/\bfifa asean cup\b|\basean cup\b/.test(value)) return { "@type": "Organization", name: "FIFA", url: "https://www.fifa.com" };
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
    location: sportsEventLocation(options.fixture, options.homeName, national),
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
