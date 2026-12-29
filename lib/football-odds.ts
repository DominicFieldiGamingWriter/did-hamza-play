export type ConsensusFootballOdds = {
  oneXTwo: { home: number | null; draw: number | null; away: number | null };
  btts: { yes: number | null; no: number | null };
  drawNoBet: { home: number | null; away: number | null };
  overUnder25: { over: number | null; under: number | null };
  asianHandicap: { line: number | null; home: number | null; away: number | null };
  updatedAt: string | null;
};

function normaliseToken(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function numericPrice(value: unknown): number | null {
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : null;
}

function getRows(payload: any): any[] {
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload)) return payload;
  return [];
}

function isConsensusRow(row: any): boolean {
  const candidates = [
    row?.bookmaker_slug,
    typeof row?.bookmaker === "string" ? row.bookmaker : null,
    row?.bookmaker?.slug,
    row?.bookmaker_name,
    row?.bookmaker?.name
  ];

  return candidates.some(value => normaliseToken(value) === "consensus");
}

function isFullTimePreMatchRow(row: any): boolean {
  // The all-markets REST feed is used for pre-match/full-time prices only.
  // Be defensive if the provider includes an explicit in-play flag.
  if (row?.is_live === true) return false;

  const period = row?.period ??
    row?.market_period ??
    row?.period_code ??
    row?.period_name;

  if (period === null || period === undefined || String(period).trim() === "") {
    return true;
  }

  return ["ft", "fulltime", "fulltime90", "match", "regulation"]
    .includes(normaliseToken(period));
}

function numericLine(row: any): number | null {
  const rawLine = row?.line ?? row?.market_line;
  if (rawLine === null || rawLine === undefined || String(rawLine).trim() === "") {
    return null;
  }

  const line = Number(rawLine);
  return Number.isFinite(line) ? line : null;
}

function pricesForMarket<T extends string>(
  rows: any[],
  market: string,
  outcomeGroups: Record<T, string[]>,
  expectedLine?: number
): Record<T, number | null> {
  const prices = {} as Record<T, number | null>;
  const keys = Object.keys(outcomeGroups) as T[];

  for (const key of keys) prices[key] = null;

  for (const row of rows) {
    if (normaliseToken(row?.market) !== normaliseToken(market)) continue;

    if (expectedLine !== undefined) {
      const line = numericLine(row);
      if (line === null || Math.abs(line - expectedLine) > 0.0001) continue;
    }

    const outcome = normaliseToken(row?.outcome);
    const key = keys.find(candidate =>
      outcomeGroups[candidate].some(alias => normaliseToken(alias) === outcome)
    );
    if (!key || prices[key] !== null) continue;

    prices[key] = numericPrice(
      row?.decimal_odds ?? row?.price ?? row?.odds
    );
  }

  return prices;
}

type AsianHandicapCandidate = {
  line: number;
  home: number | null;
  away: number | null;
};

function isBetterBalancedHandicap(
  candidate: AsianHandicapCandidate & { home: number; away: number },
  current: AsianHandicapCandidate & { home: number; away: number }
): boolean {
  const candidateImbalance = Math.abs(candidate.home - candidate.away);
  const currentImbalance = Math.abs(current.home - current.away);
  if (candidateImbalance !== currentImbalance) {
    return candidateImbalance < currentImbalance;
  }

  const candidateCloseness =
    Math.abs(candidate.home - 2) + Math.abs(candidate.away - 2);
  const currentCloseness =
    Math.abs(current.home - 2) + Math.abs(current.away - 2);
  if (candidateCloseness !== currentCloseness) {
    return candidateCloseness < currentCloseness;
  }

  return Math.abs(candidate.line) < Math.abs(current.line);
}

function selectAsianHandicap(rows: any[]): ConsensusFootballOdds["asianHandicap"] {
  const candidateLines: number[] = [];

  for (const row of rows) {
    if (normaliseToken(row?.market) !== "asianhandicap") continue;

    const line = numericLine(row);
    if (line === null) continue;
    if (candidateLines.some(existing => Math.abs(existing - line) <= 0.0001)) continue;

    candidateLines.push(line);
  }

  if (candidateLines.length === 0) {
    return { line: null, home: null, away: null };
  }

  const candidates = candidateLines.map(line => ({
    line,
    ...pricesForMarket(rows, "asian_handicap", {
      home: ["home", "1"],
      away: ["away", "2"]
    }, line)
  }));

  const twoSided = candidates.filter(
    (candidate): candidate is AsianHandicapCandidate & { home: number; away: number } =>
      candidate.home !== null && candidate.away !== null
  );

  if (twoSided.length === 0) {
    return candidates[0];
  }

  let best = twoSided[0];
  for (const candidate of twoSided.slice(1)) {
    if (isBetterBalancedHandicap(candidate, best)) best = candidate;
  }

  return best;
}

export function parseConsensusFootballOdds(payload: any): ConsensusFootballOdds {
  const consensusRows = getRows(payload).filter(
    row => isConsensusRow(row) && isFullTimePreMatchRow(row)
  );

  const oneXTwo = pricesForMarket(consensusRows, "1x2", {
    home: ["HOME", "1"],
    draw: ["DRAW", "X"],
    away: ["AWAY", "2"]
  });
  const btts = pricesForMarket(consensusRows, "btts", {
    yes: ["yes"],
    no: ["no"]
  });
  const drawNoBet = pricesForMarket(consensusRows, "draw_no_bet", {
    home: ["HOME", "1"],
    away: ["AWAY", "2"]
  });
  const overUnder25 = pricesForMarket(consensusRows, "over_under_25", {
    over: ["over"],
    under: ["under"]
  }, 2.5);
  // Pick the most balanced full-time consensus handicap line.
  // BSD's line is home-relative, so the away side is its exact opposite.
  const asianHandicap = selectAsianHandicap(consensusRows);

  const timestamps = consensusRows
    .map(row => typeof row?.updated_at === "string" ? row.updated_at : null)
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => Date.parse(b) - Date.parse(a));

  return {
    oneXTwo,
    btts,
    drawNoBet,
    overUnder25,
    asianHandicap,
    updatedAt: timestamps[0] ?? null
  };
}
