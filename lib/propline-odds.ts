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

const PROPLINE_TIMEOUT_MS = 15_000;
const HOUR_MS = 60 * 60 * 1000;
const DISCOVERY_FALLBACK_MS = 12 * HOUR_MS;

export type PlayerOddsRefreshRecord = {
  fixture: {
    id: string | null;
    kickoff: string | null;
    home: string | null;
    away: string | null;
  } | null;
  event_id: string | null;
  sport_key: string | null;
  last_attempt_at: string | null;
  backoff_until: string | null;
  rediscover: boolean;
  daily_used: number | null;
  daily_remaining: number | null;
  daily_reset: string | null;
  last_outcome: string | null;
};

type PropLineResponse = {
  status: number;
  payload: any;
  headers: Headers;
};

class PropLineRequestError extends Error {
  status: number;
  retryAfterMs: number | null;
  dailyRemaining: number | null;
  dailyReset: string | null;

  constructor(status: number, retryAfterMs: number | null, dailyRemaining: number | null, dailyReset: string | null) {
    super(`PropLine request failed with HTTP ${status}.`);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.dailyRemaining = dailyRemaining;
    this.dailyReset = dailyReset;
  }
}

function optionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function headerNumber(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null || raw.trim() === "") return null;
  return optionalNumber(raw);
}

function parseResetAt(value: string | null): number {
  if (!value) return 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric > 1_000_000_000_000 ? numeric : numeric * 1000;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function quotaBlockExpiresAt(record: Pick<PlayerOddsRefreshRecord, "daily_reset" | "last_attempt_at">, now: number): number {
  const storedReset = parseResetAt(record.daily_reset);
  if (storedReset > 0) return storedReset;
  const basis = eventTimestamp(record.last_attempt_at) || now;
  return Date.parse(nextUtcMidnight(basis));
}

function sameOddsFixture(
  previous: PlayerOddsRefreshRecord["fixture"],
  current: PlayerOddsRefreshRecord["fixture"]
): boolean {
  if (!previous || !current) return false;
  if (previous.id && current.id && previous.id !== current.id) return false;
  const previousKickoff = eventTimestamp(previous.kickoff);
  const currentKickoff = eventTimestamp(current.kickoff);
  if (previousKickoff > 0 && currentKickoff > 0) return Math.abs(previousKickoff - currentKickoff) < 60_000;
  return Boolean(previous.id && current.id && previous.id === current.id);
}

function nextUtcMidnight(now: number): string {
  const date = new Date(now);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1)).toISOString();
}

function retryAfterMs(headers: Headers, now: number): number | null {
  const raw = headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const at = Date.parse(raw);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, at - now);
}

function readQuota(headers: Headers) {
  return {
    daily_used: headerNumber(headers, "x-daily-used"),
    daily_remaining: headerNumber(headers, "x-daily-remaining"),
    daily_reset: headers.get("x-daily-reset")
  };
}

export function parsePlayerOddsRefresh(value: unknown): PlayerOddsRefreshRecord {
  const record = value && typeof value === "object" ? value as Record<string, any> : {};
  const fixture = record.fixture && typeof record.fixture === "object" ? record.fixture : null;
  return {
    fixture: fixture ? {
      id: fixture.id == null ? null : String(fixture.id),
      kickoff: typeof fixture.kickoff === "string" ? fixture.kickoff : null,
      home: typeof fixture.home === "string" ? fixture.home : null,
      away: typeof fixture.away === "string" ? fixture.away : null
    } : null,
    event_id: record.event_id == null ? null : String(record.event_id),
    sport_key: typeof record.sport_key === "string" ? record.sport_key : null,
    last_attempt_at: typeof record.last_attempt_at === "string" ? record.last_attempt_at : null,
    backoff_until: typeof record.backoff_until === "string" ? record.backoff_until : null,
    rediscover: record.rediscover === true,
    daily_used: optionalNumber(record.daily_used),
    daily_remaining: optionalNumber(record.daily_remaining),
    daily_reset: typeof record.daily_reset === "string" ? record.daily_reset : null,
    last_outcome: typeof record.last_outcome === "string" ? record.last_outcome : null
  };
}

export function oddsRefreshIntervalMs(kickoff: string | null, now: number): number {
  const kickoffMs = eventTimestamp(kickoff);
  if (kickoffMs <= 0) return DISCOVERY_FALLBACK_MS;
  const hours = (kickoffMs - now) / HOUR_MS;
  if (hours > 48) return 12 * HOUR_MS;
  if (hours > 6) return 6 * HOUR_MS;
  return HOUR_MS;
}

function fixtureRecord(fixture: any): PlayerOddsRefreshRecord["fixture"] {
  const parsed = preferredFixtureFromUnknown(fixture);
  if (!parsed) return null;
  const id = fixture?.id ?? fixture?.event_id ?? null;
  return {
    id: id == null ? null : String(id),
    kickoff: parsed.kickoff ?? null,
    home: parsed.home ?? null,
    away: parsed.away ?? null
  };
}

function storedOddsMatchFixture(odds: StoredPlayerOdds | null, fixture: PreferredFixture | null, sportKeys: string[]): boolean {
  if (!odds || !fixture || !odds.event_id || !odds.sport_key || !sportKeys.includes(odds.sport_key)) return false;
  const oddsTime = eventTimestamp(odds.commence_time);
  const fixtureTime = eventTimestamp(fixture.kickoff ?? null);
  if (oddsTime <= 0 || fixtureTime <= 0) return false;
  return Math.abs(oddsTime - fixtureTime) <= SAME_FIXTURE_WINDOW_MS;
}

function mergePartialMarkets(
  previous: StoredPlayerOdds | null,
  next: StoredPlayerOdds
): StoredPlayerOdds {
  if (!previous) return next;
  const markets = { ...next.markets };
  for (const key of PROPLINE_MARKET_KEYS) {
    if (!markets[key] && previous.markets[key]) markets[key] = previous.markets[key];
  }
  return { ...next, markets };
}

function fixtureStatus(fixture: any): string {
  return String(fixture?.status ?? fixture?.time?.status ?? fixture?.provider_status ?? "").trim().toLowerCase();
}

export function isFutureOddsFixture(fixture: any, now = Date.now()): boolean {
  if (!fixture || typeof fixture !== "object") return false;
  const status = fixtureStatus(fixture);
  if (["live", "inplay", "in_play", "1st_half", "2nd_half", "halftime", "ht", "finished", "ft", "aet", "ap", "extra_time", "penalties"].includes(status)) {
    return false;
  }
  const kickoffMs = eventTimestamp(preferredFixtureFromUnknown(fixture)?.kickoff ?? null);
  return kickoffMs > now;
}

export function selectOddsClubFixture(fixtures: unknown, now = Date.now()): any | null {
  if (!Array.isArray(fixtures)) return null;
  return fixtures.find((fixture) => fixture?.tracked_team_type === "club" && isFutureOddsFixture(fixture, now)) ?? null;
}

function nextClubFixtureFromStored(fixtures: unknown, teamType = "club"): any | null {
  if (!Array.isArray(fixtures)) return null;
  const now = Date.now();
  return fixtures.find((fixture) => {
    if (!fixture || typeof fixture !== "object") return false;
    if (fixture.tracked_team_type && fixture.tracked_team_type !== teamType) return false;
    return isFutureOddsFixture(fixture, now);
  }) ?? null;
}

function canonicalStored(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonicalStored);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>).sort().map((key) => [key, canonicalStored((value as Record<string, unknown>)[key])])
    );
  }
  return value;
}

export function sameStoredJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalStored(left ?? null)) === JSON.stringify(canonicalStored(right ?? null));
}

async function propLineGet(path: string, apiKey: string): Promise<PropLineResponse> {
  const url = new URL(`${PROPLINE_BASE_URL}${path}`);
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-API-Key": apiKey
    },
    cache: "no-store",
    signal: AbortSignal.timeout(PROPLINE_TIMEOUT_MS)
  });

  if (response.status === 404 || response.status === 422) {
    return { status: response.status, payload: null, headers: response.headers };
  }

  if (!response.ok) {
    const quota = readQuota(response.headers);
    throw new PropLineRequestError(
      response.status,
      retryAfterMs(response.headers, Date.now()),
      quota.daily_remaining,
      quota.daily_reset
    );
  }

  return { status: response.status, payload: await response.json(), headers: response.headers };
}

async function discoverMatchingEvent(
  target: PropLinePlayerTarget,
  apiKey: string,
  preferredFixture: PreferredFixture | null,
  quota: { daily_used: number | null; daily_remaining: number | null; daily_reset: string | null }
): Promise<PropLineEvent | null> {
  const now = Date.now();
  for (const sportKey of target.sportKeys) {
    const response = await propLineGet(`/sports/${encodeURIComponent(sportKey)}/events`, apiKey);
    Object.assign(quota, readQuota(response.headers));
    const matches: PropLineEvent[] = [];
    for (const raw of asArray(response.payload)) {
      const event = parseEvent(raw, sportKey);
      if (!event || !eventInvolvesTeam(event, target.teamAliases)) continue;
      const kickoff = eventTimestamp(event.commence_time);
      if (kickoff > 0 && kickoff < now) continue;
      if (preferredFixture && !fixtureMatchesEvent(event, preferredFixture, target.teamAliases)) continue;
      matches.push(event);
    }
    const matched = sortEventsByKickoff(matches)[0] ?? null;
    if (matched) return matched;
  }
  return null;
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

function keepOddsForFixture(previousValue: unknown, fixture: PreferredFixture | null): StoredPlayerOdds | null {
  const previous = parseStoredPlayerOdds(previousValue);
  if (!previous || !fixture) return null;
  const hint = {
    commence_time: fixture.kickoff ?? null,
    match: [fixture.home, fixture.away].filter(Boolean).join(" vs ")
  };
  return isSamePlayerOddsFixture(previous, hint) ? previous : null;
}

export async function refreshStoredPlayerOdds(options: {
  target: PropLinePlayerTarget;
  previous: unknown;
  previousRefresh?: unknown;
  preferredFixture?: any;
  storedFixtures?: unknown;
  fixtureListOk?: boolean;
  now?: number;
}): Promise<{ odds: StoredPlayerOdds | null; refresh: PlayerOddsRefreshRecord }> {
  const now = options.now ?? Date.now();
  const previousRefresh = parsePlayerOddsRefresh(options.previousRefresh);
  const fixtureListOk = options.fixtureListOk !== false;
  let preferred = options.preferredFixture ?? null;
  if (preferred && !isFutureOddsFixture(preferred, now)) preferred = null;
  if (!preferred) preferred = nextClubFixtureFromStored(options.storedFixtures);
  const fixture = preferredFixtureFromUnknown(preferred);
  const fixtureInfo = fixtureRecord(preferred);
  const previousOdds = parseStoredPlayerOdds(options.previous);
  const keptOdds = keepOddsForFixture(options.previous, fixture);
  const baseRecord = (outcome: string, extra: Partial<PlayerOddsRefreshRecord> = {}): PlayerOddsRefreshRecord => ({
    ...previousRefresh,
    fixture: fixtureInfo,
    last_outcome: outcome,
    ...extra
  });

  if (!fixture) {
    const lastAttempt = eventTimestamp(previousRefresh.last_attempt_at);
    if (lastAttempt > 0 && now - lastAttempt < DISCOVERY_FALLBACK_MS) {
      return { odds: null, refresh: previousRefresh };
    }
    return {
      odds: null,
      refresh: baseRecord(fixtureListOk ? "no_supported_fixture" : "fixture_list_unavailable", {
        last_attempt_at: new Date(now).toISOString(),
        fixture: null
      })
    };
  }

  const kickoff = fixture?.kickoff ?? null;
  const interval = oddsRefreshIntervalMs(kickoff, now);
  const backoffUntil = eventTimestamp(previousRefresh.backoff_until);
  const lastAttempt = eventTimestamp(previousRefresh.last_attempt_at);
  const quotaExpired = now >= quotaBlockExpiresAt(previousRefresh, now);
  const remaining = quotaExpired ? null : previousRefresh.daily_remaining;
  const hoursToKickoff = kickoff ? (eventTimestamp(kickoff) - now) / HOUR_MS : null;
  const fixtureUnchanged = sameOddsFixture(previousRefresh.fixture, fixtureInfo);

  if (backoffUntil > now) {
    return { odds: keptOdds, refresh: previousRefresh };
  }
  if (remaining !== null && remaining <= 0) {
    return {
      odds: keptOdds,
      refresh: baseRecord("daily_cap", { backoff_until: new Date(quotaBlockExpiresAt(previousRefresh, now)).toISOString() })
    };
  }
  if (remaining !== null && remaining <= 200 && hoursToKickoff !== null && hoursToKickoff > 48) {
    return { odds: keptOdds, refresh: baseRecord("quota_skip_far_fixture") };
  }
  if (fixtureUnchanged && lastAttempt > 0 && now - lastAttempt < interval) {
    return { odds: keptOdds, refresh: previousRefresh };
  }

  const apiKey = String(process.env.PROPLINE_API_KEY ?? "").trim();
  if (!apiKey) {
    return { odds: keptOdds, refresh: baseRecord("missing_key") };
  }

  const quota = {
    daily_used: previousRefresh.daily_used,
    daily_remaining: previousRefresh.daily_remaining,
    daily_reset: previousRefresh.daily_reset
  };
  const attemptedAt = new Date(now).toISOString();

  try {
    let event: PropLineEvent | null = null;
    const canUseStoredEvent = !previousRefresh.rediscover && storedOddsMatchFixture(previousOdds, fixture, options.target.sportKeys);
    if (canUseStoredEvent && previousOdds) {
      event = {
        id: previousOdds.event_id,
        sport_key: previousOdds.sport_key,
        home_team: previousOdds.match.split(" vs ")[0] ?? "",
        away_team: previousOdds.match.split(" vs ")[1] ?? "",
        commence_time: previousOdds.commence_time
      };
    } else {
      event = await discoverMatchingEvent(options.target, apiKey, fixture, quota);
    }

    if (!event) {
      return {
        odds: keptOdds,
        refresh: baseRecord("no_matching_event", {
          last_attempt_at: attemptedAt,
          rediscover: false,
          backoff_until: null,
          ...quota
        })
      };
    }

    const oddsResponse = await propLineGet(
      `/sports/${encodeURIComponent(event.sport_key)}/events/${encodeURIComponent(event.id)}/odds?markets=${PROPLINE_MARKETS}`,
      apiKey
    );
    Object.assign(quota, readQuota(oddsResponse.headers));

    if (oddsResponse.status === 404 && canUseStoredEvent) {
      return {
        odds: keptOdds,
        refresh: baseRecord("stored_event_missing", {
          last_attempt_at: attemptedAt,
          rediscover: true,
          event_id: event.id,
          sport_key: event.sport_key,
          backoff_until: null,
          ...quota
        })
      };
    }

    const fetched = oddsResponse.payload ? buildStoredPlayerOdds(event, oddsResponse.payload, options.target.playerAliases) : null;
    if (!fetched) {
      return {
        odds: keptOdds,
        refresh: baseRecord("empty_odds", {
          last_attempt_at: attemptedAt,
          rediscover: false,
          event_id: event.id,
          sport_key: event.sport_key,
          backoff_until: null,
          ...quota
        })
      };
    }

    const merged = mergePartialMarkets(keptOdds, fetched);
    return {
      odds: merged,
      refresh: baseRecord("updated", {
        last_attempt_at: attemptedAt,
        rediscover: false,
        event_id: merged.event_id,
        sport_key: merged.sport_key,
        backoff_until: null,
        ...quota
      })
    };
  } catch (error) {
    const requestError = error instanceof PropLineRequestError ? error : null;
    const stop = requestError && (requestError.status === 401 || requestError.status === 403 || requestError.status === 429 || requestError.status >= 500);
    let backoffUntilIso: string | null = null;
    if (stop && requestError) {
      const dailyCap = requestError.status === 429 && (requestError.dailyRemaining === 0 || requestError.dailyRemaining === null && remaining === 0);
      if (dailyCap || requestError.dailyRemaining === 0) backoffUntilIso = requestError.dailyReset ?? nextUtcMidnight(now);
      else if (requestError.retryAfterMs !== null) backoffUntilIso = new Date(now + requestError.retryAfterMs).toISOString();
      else backoffUntilIso = new Date(now + interval).toISOString();
    }
    console.error("PROPLINE_PLAYER_ODDS_REFRESH_FAILED", {
      player: options.target.playerName,
      error: error instanceof Error ? error.message : "Unknown PropLine refresh error."
    });
    return {
      odds: keptOdds,
      refresh: baseRecord(stop ? "backoff" : "failed", {
        last_attempt_at: attemptedAt,
        backoff_until: backoffUntilIso,
        daily_remaining: requestError?.dailyRemaining ?? quota.daily_remaining,
        daily_reset: requestError?.dailyReset ?? quota.daily_reset,
        daily_used: quota.daily_used
      })
    };
  }
}
