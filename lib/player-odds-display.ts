const SAME_FIXTURE_WINDOW_MS = 3 * 60 * 60 * 1000;

export const HOMEPAGE_PLAYER_ODDS_MARKETS = [
  { key: "first_goalscorer", label: "First goalscorer" },
  { key: "anytime_goalscorer", label: "Anytime goalscorer" },
  { key: "to_be_booked", label: "To be booked" },
  { key: "player_to_assist", label: "To assist" }
] as const;

export type HomepagePlayerOddsMarketKey = (typeof HOMEPAGE_PLAYER_ODDS_MARKETS)[number]["key"];

export type HomepagePlayerOddsTile = {
  key: HomepagePlayerOddsMarketKey;
  label: string;
  price: string;
};

export type HomepagePlayerOddsFixtureHint = {
  match?: string | null;
  commence_time?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

function normaliseMatchName(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function timestampMs(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function formatHomepagePlayerOddsPrice(value: unknown): string {
  const record = asRecord(value);
  const price = Number(record ? record.price : value);
  if (!Number.isFinite(price) || price <= 1) return "N/A";
  return price.toFixed(2);
}

export function storedPlayerOddsMatchFixture(
  stored: unknown,
  fixture: HomepagePlayerOddsFixtureHint | null | undefined
): boolean {
  const record = asRecord(stored);
  if (!record || !fixture) return false;

  const storedTime = timestampMs(record.commence_time);
  const fixtureTime = timestampMs(fixture.commence_time);
  if (storedTime > 0 && fixtureTime > 0) {
    return Math.abs(storedTime - fixtureTime) <= SAME_FIXTURE_WINDOW_MS;
  }

  const storedMatch = normaliseMatchName(record.match);
  const fixtureMatch = normaliseMatchName(fixture.match);
  return Boolean(
    storedMatch &&
    fixtureMatch &&
    (storedMatch === fixtureMatch || storedMatch.includes(fixtureMatch) || fixtureMatch.includes(storedMatch))
  );
}

export function homepagePlayerOddsTiles(
  stored: unknown,
  fixture: HomepagePlayerOddsFixtureHint | null | undefined
): HomepagePlayerOddsTile[] {
  const record = asRecord(stored);
  const markets = asRecord(record?.markets);
  const useStoredPrices = Boolean(markets) && storedPlayerOddsMatchFixture(stored, fixture);

  return HOMEPAGE_PLAYER_ODDS_MARKETS.map((market) => ({
    key: market.key,
    label: market.label,
    price: useStoredPrices ? formatHomepagePlayerOddsPrice(markets?.[market.key]) : "N/A"
  }));
}

export function homepagePlayerOddsSubtitle(
  fixtureName: string | null | undefined,
  playerName = "Hamza Choudhury"
): string {
  const fixture = String(fixtureName ?? "").trim();
  return fixture ? `${fixture} · ${playerName}` : playerName;
}
