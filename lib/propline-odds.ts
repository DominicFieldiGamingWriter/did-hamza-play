const PROPLINE_BASE_URL = "https://api.prop-line.com/v1";
const PROPLINE_MARKETS = "first_goal_scorer,anytime_goal_scorer,player_cards,player_assists";
const SAME_FIXTURE_WINDOW_MS = 3 * 60 * 60 * 1000;
const PREFERRED_FIXTURE_WINDOW_MS = 36 * 60 * 60 * 1000;

export const PROPLINE_MARKET_KEYS = [
  "first_goalscorer",
  "anytime_goalscorer",
  "to_be_booked",
  "player_to_assist"
] as const;

export type PropLineStoredMarketKey = (typeof PROPLINE_MARKET_KEYS)[number];

const SOURCE_MARKET_TO_STORED: Record<string, PropLineStoredMarketKey> = {
  first_goal_scorer: "first_goalscorer",
  first_goalscorer: "first_goalscorer",
  anytime_goal_scorer: "anytime_goalscorer",
  anytime_goalscorer: "anytime_goalscorer",
  player_cards: "to_be_booked",
  to_be_booked: "to_be_booked",
  player_assists: "player_to_assist",
  player_to_assist: "player_to_assist"
};

const NEGATIVE_OUTCOME_NAMES = new Set([
  "no",
  "under",
  "not",
  "none",
  "neither"
]);

const POSITIVE_OUTCOME_NAMES = new Set([
  "yes",
  "over",
  "to score",
  "anytime",
  "first",
  "booked",
  "card"
]);

export type AggregatedPlayerMarket = {
  price: number;
  bookmaker_count: number;
};

export type StoredPlayerOdds = {
  event_id: string;
  sport_key: string;
  match: string;
  commence_time: string | null;
  updated_at: string;
  markets: Record<PropLineStoredMarketKey, AggregatedPlayerMarket | null>;
};

export type PropLinePlayerTarget = {
  playerName: string;
  playerAliases: string[];
  teamName: string;
  teamAliases: string[];
  sportKeys: string[];
};

export const HAMZA_PROPLINE_TARGET: PropLinePlayerTarget = {
  playerName: "Hamza Choudhury",
  playerAliases: ["hamza choudhury", "choudhury"],
  teamName: "Sheffield United",
  teamAliases: ["sheffield united", "sheff utd", "sheffield utd", "shu"],
  sportKeys: ["soccer_championship", "soccer_fa_cup", "soccer_england_efl_cup"]
};

export const TROY_PROPLINE_TARGET: PropLinePlayerTarget = {
  playerName: "Troy Parrott",
  playerAliases: ["troy parrott", "parrott"],
  teamName: "Real Betis",
  teamAliases: ["real betis", "betis", "real betis balompie"],
  sportKeys: ["soccer_la_liga", "soccer_uefa_champions_league", "soccer_spain_copa_del_rey"]
};

type PropLineEvent = {
  id: string;
  sport_key: string;
  home_team: string;
  away_team: string;
  commence_time: string | null;
};

type PreferredFixture = {
  home?: string | null;
  away?: string | null;
  kickoff?: string | null;
};

function asArray(value: unknown): any[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data;
    if (Array.isArray(record.events)) return record.events;
    if (Array.isArray(record.results)) return record.results;
  }
  return [];
}

function unwrapOddsPayload(payload: any): any {
  if (!payload || typeof payload !== "object") return null;
  if (Array.isArray(payload.bookmakers)) return payload;
  if (payload.data && typeof payload.data === "object" && Array.isArray(payload.data.bookmakers)) {
    return payload.data;
  }
  return payload;
}

export function americanOddsToDecimal(price: unknown): number | null {
  const value = Number(price);
  if (!Number.isFinite(value) || value === 0) return null;

  const decimal = value >= 100
    ? 1 + value / 100
    : value <= -100
      ? 1 + 100 / Math.abs(value)
      : value;

  if (!Number.isFinite(decimal) || decimal <= 1) return null;
  return Math.round(decimal * 100) / 100;
}

export function normalisePropLineName(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\([^)]*\)/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function playerNameMatches(
  candidate: unknown,
  aliases: string[]
): boolean {
  const normalisedCandidate = normalisePropLineName(candidate);
  if (!normalisedCandidate) return false;

  const candidateTokens = normalisedCandidate.split(" ");
  return aliases.some((alias) => {
    const normalisedAlias = normalisePropLineName(alias);
    if (!normalisedAlias) return false;
    if (normalisedCandidate === normalisedAlias) return true;
    if (normalisedCandidate.includes(normalisedAlias) && normalisedAlias.includes(" ")) {
      return true;
    }

    const aliasTokens = normalisedAlias.split(" ");
    if (aliasTokens.length === 1) {
      return candidateTokens.includes(aliasTokens[0]);
    }

    return aliasTokens.every((token) => candidateTokens.includes(token));
  });
}

function teamNameMatches(candidate: unknown, aliases: string[]): boolean {
  const normalisedCandidate = normalisePropLineName(candidate);
  if (!normalisedCandidate) return false;

  return aliases.some((alias) => {
    const normalisedAlias = normalisePropLineName(alias);
    if (!normalisedAlias) return false;
    if (normalisedCandidate === normalisedAlias) return true;
    if (normalisedAlias.length >= 5 && normalisedCandidate.includes(normalisedAlias)) return true;
    if (normalisedCandidate.length >= 5 && normalisedAlias.includes(normalisedCandidate)) return true;
    return false;
  });
}

function eventInvolvesTeam(event: PropLineEvent, aliases: string[]): boolean {
  return teamNameMatches(event.home_team, aliases) || teamNameMatches(event.away_team, aliases);
}

function eventTimestamp(value: string | null | undefined): number {
  if (!value) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function outcomePlayerLabel(outcome: any): string {
  const description = String(outcome?.description ?? "").trim();
  const name = String(outcome?.name ?? "").trim();
  const normalisedName = normalisePropLineName(name);

  if (description) return description;
  if (name && !NEGATIVE_OUTCOME_NAMES.has(normalisedName) && !POSITIVE_OUTCOME_NAMES.has(normalisedName)) {
    return name;
  }
  return name;
}

function isPositivePlayerOutcome(outcome: any, aliases: string[]): boolean {
  const name = normalisePropLineName(outcome?.name);
  if (NEGATIVE_OUTCOME_NAMES.has(name)) return false;

  const label = outcomePlayerLabel(outcome);
  if (!playerNameMatches(label, aliases) && !playerNameMatches(outcome?.name, aliases)) {
    return false;
  }

  if (!name || POSITIVE_OUTCOME_NAMES.has(name) || playerNameMatches(outcome?.name, aliases)) {
    return true;
  }

  // Some books put the player in `name` and a market label in `description`.
  return playerNameMatches(outcome?.description, aliases);
}

export function collectBookmakerMarketPrices(
  oddsPayload: any,
  aliases: string[]
): Record<PropLineStoredMarketKey, number[]> {
  const collected: Record<PropLineStoredMarketKey, number[]> = {
    first_goalscorer: [],
    anytime_goalscorer: [],
    to_be_booked: [],
    player_to_assist: []
  };

  const payload = unwrapOddsPayload(oddsPayload);
  const bookmakers = Array.isArray(payload?.bookmakers) ? payload.bookmakers : [];

  for (const bookmaker of bookmakers) {
    const markets = Array.isArray(bookmaker?.markets) ? bookmaker.markets : [];
    const pricesForBook: Partial<Record<PropLineStoredMarketKey, number>> = {};

    for (const market of markets) {
      const storedKey = SOURCE_MARKET_TO_STORED[String(market?.key ?? "").trim()];
      if (!storedKey || pricesForBook[storedKey] !== undefined) continue;

      const outcomes = Array.isArray(market?.outcomes) ? market.outcomes : [];
      for (const outcome of outcomes) {
        if (!isPositivePlayerOutcome(outcome, aliases)) continue;
        const decimal = americanOddsToDecimal(outcome?.price);
        if (decimal === null) continue;
        pricesForBook[storedKey] = decimal;
        break;
      }
    }

    for (const key of PROPLINE_MARKET_KEYS) {
      const price = pricesForBook[key];
      if (typeof price === "number") collected[key].push(price);
    }
  }

  return collected;
}

export function aggregateDecimalOdds(prices: number[]): AggregatedPlayerMarket | null {
  const valid = prices.filter((price) => Number.isFinite(price) && price > 1);
  if (valid.length === 0) return null;

  const average = valid.reduce((sum, price) => sum + price, 0) / valid.length;
  return {
    price: Math.round(average * 100) / 100,
    bookmaker_count: valid.length
  };
}

export function aggregatePlayerMarkets(
  oddsPayload: any,
  aliases: string[]
): Record<PropLineStoredMarketKey, AggregatedPlayerMarket | null> {
  const collected = collectBookmakerMarketPrices(oddsPayload, aliases);
  return {
    first_goalscorer: aggregateDecimalOdds(collected.first_goalscorer),
    anytime_goalscorer: aggregateDecimalOdds(collected.anytime_goalscorer),
    to_be_booked: aggregateDecimalOdds(collected.to_be_booked),
    player_to_assist: aggregateDecimalOdds(collected.player_to_assist)
  };
}

function hasAnyMarketPrice(
  markets: Record<PropLineStoredMarketKey, AggregatedPlayerMarket | null> | null | undefined
): boolean {
  if (!markets) return false;
  return PROPLINE_MARKET_KEYS.some((key) => {
    const market = markets[key];
    return Boolean(market && Number.isFinite(market.price) && market.price > 1 && market.bookmaker_count > 0);
  });
}

export function parseStoredPlayerOdds(value: unknown): StoredPlayerOdds | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, any>;
  const markets = record.markets && typeof record.markets === "object" ? record.markets : null;
  if (!markets) return null;

  const parsedMarkets = {
    first_goalscorer: parseMarket(markets.first_goalscorer),
    anytime_goalscorer: parseMarket(markets.anytime_goalscorer),
    to_be_booked: parseMarket(markets.to_be_booked),
    player_to_assist: parseMarket(markets.player_to_assist)
  };

  if (!hasAnyMarketPrice(parsedMarkets)) return null;

  return {
    event_id: String(record.event_id ?? ""),
    sport_key: String(record.sport_key ?? ""),
    match: String(record.match ?? ""),
    commence_time: typeof record.commence_time === "string" ? record.commence_time : null,
    updated_at: typeof record.updated_at === "string" ? record.updated_at : "",
    markets: parsedMarkets
  };
}

function parseMarket(value: any): AggregatedPlayerMarket | null {
  const price = Number(value?.price);
  const bookmakerCount = Number(value?.bookmaker_count);
  if (!Number.isFinite(price) || price <= 1) return null;
  if (!Number.isFinite(bookmakerCount) || bookmakerCount <= 0) return null;
  return {
    price: Math.round(price * 100) / 100,
    bookmaker_count: Math.round(bookmakerCount)
  };
}

export function isSamePlayerOddsFixture(
  previous: StoredPlayerOdds | null,
  next: { event_id?: string | null; commence_time?: string | null; match?: string | null } | null
): boolean {
  if (!previous || !next) return false;
  if (previous.event_id && next.event_id && previous.event_id === String(next.event_id)) {
    return true;
  }

  const previousTime = eventTimestamp(previous.commence_time);
  const nextTime = eventTimestamp(next.commence_time ?? null);
  if (previousTime > 0 && nextTime > 0 && Math.abs(previousTime - nextTime) <= SAME_FIXTURE_WINDOW_MS) {
    return true;
  }

  const previousMatch = normalisePropLineName(previous.match);
  const nextMatch = normalisePropLineName(next.match);
  return Boolean(previousMatch && nextMatch && (
    previousMatch === nextMatch ||
    previousMatch.includes(nextMatch) ||
    nextMatch.includes(previousMatch)
  ));
}

export function preservePlayerOdds(
  previousValue: unknown,
  nextValue: StoredPlayerOdds | null,
  fixtureHint?: { event_id?: string | null; commence_time?: string | null; match?: string | null } | null
): StoredPlayerOdds | null {
  if (nextValue && hasAnyMarketPrice(nextValue.markets)) {
    return nextValue;
  }

  const previous = parseStoredPlayerOdds(previousValue);
  if (!previous) return null;

  if (fixtureHint && (fixtureHint.commence_time || fixtureHint.match || fixtureHint.event_id)) {
    return isSamePlayerOddsFixture(previous, fixtureHint) ? previous : null;
  }

  const previousTime = eventTimestamp(previous.commence_time);
  if (previousTime > 0 && previousTime < Date.now() - SAME_FIXTURE_WINDOW_MS) {
    return null;
  }

  return previous;
}

function parseEvent(raw: any, fallbackSportKey: string): PropLineEvent | null {
  const id = String(raw?.id ?? raw?.event_id ?? "").trim();
  const home = String(raw?.home_team ?? raw?.home ?? "").trim();
  const away = String(raw?.away_team ?? raw?.away ?? "").trim();
  if (!id || !home || !away) return null;

  const commence = raw?.commence_time ?? raw?.start_time ?? raw?.kickoff ?? null;
  return {
    id,
    sport_key: String(raw?.sport_key ?? fallbackSportKey),
    home_team: home,
    away_team: away,
    commence_time: typeof commence === "string" && commence.trim() ? commence : null
  };
}

function preferredFixtureFromUnknown(fixture: any): PreferredFixture | null {
  if (!fixture || typeof fixture !== "object") return null;
  const home = fixture?.home_team?.name ?? fixture?.home?.name ?? fixture?.home_team_name ?? fixture?.home_name ?? null;
  const away = fixture?.away_team?.name ?? fixture?.away?.name ?? fixture?.away_team_name ?? fixture?.away_name ?? null;
  const kickoff =
    fixture?.time?.kickoff_at ??
    fixture?.time?.start_time ??
    fixture?.kickoff_at ??
    fixture?.kickoff ??
    fixture?.event_date ??
    fixture?.date ??
    fixture?.start_time ??
    null;

  if (!home && !away && !kickoff) return null;
  return {
    home: typeof home === "string" ? home : null,
    away: typeof away === "string" ? away : null,
    kickoff: typeof kickoff === "string" ? kickoff : null
  };
}

function fixtureMatchesEvent(event: PropLineEvent, fixture: PreferredFixture, teamAliases: string[]): boolean {
  if (!eventInvolvesTeam(event, teamAliases)) return false;

  const fixtureHome = fixture.home ?? "";
  const fixtureAway = fixture.away ?? "";
  const homeMatches =
    teamNameMatches(event.home_team, [fixtureHome, ...teamAliases]) ||
    teamNameMatches(fixtureHome, [event.home_team, ...teamAliases]);
  const awayMatches =
    teamNameMatches(event.away_team, [fixtureAway, ...teamAliases]) ||
    teamNameMatches(fixtureAway, [event.away_team, ...teamAliases]);

  const teamsAlign =
    (teamNameMatches(event.home_team, teamAliases) && (!fixtureAway || teamNameMatches(event.away_team, [fixtureAway]) || teamNameMatches(fixtureAway, [event.away_team]))) ||
    (teamNameMatches(event.away_team, teamAliases) && (!fixtureHome || teamNameMatches(event.home_team, [fixtureHome]) || teamNameMatches(fixtureHome, [event.home_team])));

  if (!teamsAlign && !(homeMatches && awayMatches)) return false;

  const eventTime = eventTimestamp(event.commence_time);
  const fixtureTime = eventTimestamp(fixture.kickoff ?? null);
  if (eventTime > 0 && fixtureTime > 0) {
    return Math.abs(eventTime - fixtureTime) <= PREFERRED_FIXTURE_WINDOW_MS;
  }

  return true;
}

function sortEventsByKickoff(events: PropLineEvent[]): PropLineEvent[] {
  return [...events].sort((a, b) => {
    const aTime = eventTimestamp(a.commence_time) || Number.MAX_SAFE_INTEGER;
    const bTime = eventTimestamp(b.commence_time) || Number.MAX_SAFE_INTEGER;
    return aTime - bTime;
  });
}

async function propLineGet(path: string, apiKey: string): Promise<any | null> {
  const url = new URL(`${PROPLINE_BASE_URL}${path}`);
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-API-Key": apiKey
    },
    cache: "no-store"
  });

  if (response.status === 404 || response.status === 422) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`PropLine request failed with HTTP ${response.status}.`);
  }

  return response.json();
}

async function listUpcomingTeamEvents(
  target: PropLinePlayerTarget,
  apiKey: string
): Promise<PropLineEvent[]> {
  const now = Date.now() - 30 * 60 * 1000;
  const events: PropLineEvent[] = [];

  for (const sportKey of target.sportKeys) {
    try {
      const payload = await propLineGet(`/sports/${encodeURIComponent(sportKey)}/events`, apiKey);
      for (const raw of asArray(payload)) {
        const event = parseEvent(raw, sportKey);
        if (!event || !eventInvolvesTeam(event, target.teamAliases)) continue;
        const kickoff = eventTimestamp(event.commence_time);
        if (kickoff > 0 && kickoff < now) continue;
        events.push(event);
      }
    } catch (error) {
      console.error("PROPLINE_EVENTS_FAILED", {
        sport_key: sportKey,
        error: error instanceof Error ? error.message : "Unknown PropLine events error."
      });
    }
  }

  const unique = new Map<string, PropLineEvent>();
  for (const event of events) {
    unique.set(`${event.sport_key}:${event.id}`, event);
  }
  return sortEventsByKickoff([...unique.values()]);
}

function selectCandidateEvents(
  events: PropLineEvent[],
  target: PropLinePlayerTarget,
  preferredFixture: PreferredFixture | null
): PropLineEvent[] {
  if (events.length === 0) return [];

  if (preferredFixture) {
    const matched = events.filter((event) => fixtureMatchesEvent(event, preferredFixture, target.teamAliases));
    if (matched.length > 0) {
      const remaining = events.filter((event) => !matched.includes(event));
      return [...matched, ...remaining];
    }
  }

  return events;
}

function buildStoredPlayerOdds(
  event: PropLineEvent,
  oddsPayload: any,
  aliases: string[]
): StoredPlayerOdds | null {
  const payload = unwrapOddsPayload(oddsPayload) ?? {};
  const markets = aggregatePlayerMarkets(payload, aliases);
  if (!hasAnyMarketPrice(markets)) return null;

  const home = String(payload.home_team ?? event.home_team);
  const away = String(payload.away_team ?? event.away_team);
  const commence = typeof payload.commence_time === "string" ? payload.commence_time : event.commence_time;

  return {
    event_id: String(payload.id ?? event.id),
    sport_key: String(payload.sport_key ?? event.sport_key),
    match: `${home} vs ${away}`,
    commence_time: commence,
    updated_at: new Date().toISOString(),
    markets
  };
}

export async function fetchAggregatedPlayerOdds(
  target: PropLinePlayerTarget,
  preferredFixture?: any
): Promise<StoredPlayerOdds | null> {
  const apiKey = String(process.env.PROPLINE_API_KEY ?? "").trim();
  if (!apiKey) return null;

  const events = await listUpcomingTeamEvents(target, apiKey);
  const candidates = selectCandidateEvents(
    events,
    target,
    preferredFixtureFromUnknown(preferredFixture)
  );
  if (candidates.length === 0) return null;

  for (const event of candidates) {
    try {
      const oddsPayload = await propLineGet(
        `/sports/${encodeURIComponent(event.sport_key)}/events/${encodeURIComponent(event.id)}/odds?markets=${PROPLINE_MARKETS}`,
        apiKey
      );
      const stored = buildStoredPlayerOdds(event, oddsPayload, target.playerAliases);
      if (stored) return stored;
    } catch (error) {
      console.error("PROPLINE_ODDS_FAILED", {
        sport_key: event.sport_key,
        event_id: event.id,
        error: error instanceof Error ? error.message : "Unknown PropLine odds error."
      });
    }
  }

  return null;
}

export async function refreshStoredPlayerOdds(options: {
  target: PropLinePlayerTarget;
  previous: unknown;
  preferredFixture?: any;
}): Promise<StoredPlayerOdds | null> {
  const fixtureHint = preferredFixtureFromUnknown(options.preferredFixture);
  const hint = fixtureHint
    ? {
        commence_time: fixtureHint.kickoff ?? null,
        match: [fixtureHint.home, fixtureHint.away].filter(Boolean).join(" vs ")
      }
    : null;

  try {
    const fetched = await fetchAggregatedPlayerOdds(options.target, options.preferredFixture);
    return preservePlayerOdds(options.previous, fetched, hint ?? fetched);
  } catch (error) {
    console.error("PROPLINE_PLAYER_ODDS_REFRESH_FAILED", {
      player: options.target.playerName,
      error: error instanceof Error ? error.message : "Unknown PropLine refresh error."
    });
    return preservePlayerOdds(options.previous, null, hint);
  }
}
