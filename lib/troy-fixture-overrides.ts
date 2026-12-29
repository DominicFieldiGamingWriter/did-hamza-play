export type TroyFixtureOverride = {
  kickoff?: string;
  kickoff_confirmed?: boolean;
  home?: RegExp;
  away?: RegExp;
  datePrefix?: string;
};

export const TROY_FIXTURE_OVERRIDES: Record<number, TroyFixtureOverride> = {
  215717: {
    kickoff: "2027-01-16T17:30:00.000Z",
    kickoff_confirmed: true
  },
  215726: {
    kickoff_confirmed: false
  }
};

export const TROY_FIXTURE_OVERRIDE_MATCHERS: TroyFixtureOverride[] = [
  { home: /real madrid/i, away: /real betis|betis/i, datePrefix: "2027-01-24", kickoff_confirmed: false },
  { home: /real betis|betis/i, away: /elche/i, datePrefix: "2027-01-31", kickoff_confirmed: false },
  { home: /real betis|betis/i, away: /sevilla/i, datePrefix: "2027-02-07", kickoff_confirmed: false }
];

function fixtureId(fixture: any): number {
  const id = Number(fixture?.id ?? fixture?.event_id);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

function teamName(fixture: any, side: "home" | "away"): string {
  const team = fixture?.[side] ?? fixture?.[`${side}_team`];
  const candidates = [
    typeof team === "string" ? team : null,
    team?.name,
    fixture?.[`${side}_team_name`],
    fixture?.[`${side}_name`]
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function fixtureKickoffValue(fixture: any): string | null {
  const value = fixture?.time?.kickoff_at ?? fixture?.time?.start_time ??
    fixture?.kickoff_at ?? fixture?.kickoff ?? fixture?.event_date ??
    fixture?.date ?? fixture?.start_time;
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

function zonedClock(iso: string, timeZone: string): { hour: string; minute: string } | null {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone
  }).formatToParts(parsed);
  const hour = parts.find((part) => part.type === "hour")?.value;
  const minute = parts.find((part) => part.type === "minute")?.value;
  return hour && minute ? { hour, minute } : null;
}

export function isPlaceholderKickoff(iso: string | null | undefined): boolean {
  if (!iso || !Number.isFinite(Date.parse(iso))) return true;
  const utc = zonedClock(iso, "UTC");
  const madrid = zonedClock(iso, "Europe/Madrid");
  if (utc?.hour === "00" && utc.minute === "00") return true;
  if (madrid?.hour === "00" && madrid.minute === "00") return true;
  if (madrid?.hour === "01" && madrid.minute === "00") return true;
  return false;
}

function matcherFits(fixture: any, matcher: TroyFixtureOverride): boolean {
  const home = teamName(fixture, "home");
  const away = teamName(fixture, "away");
  if (matcher.home && !matcher.home.test(home)) return false;
  if (matcher.away && !matcher.away.test(away)) return false;
  if (matcher.datePrefix) {
    const kickoff = fixtureKickoffValue(fixture);
    if (!kickoff) return false;
    const utcDate = new Date(kickoff).toISOString().slice(0, 10);
    const irishDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Dublin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date(kickoff));
    if (utcDate !== matcher.datePrefix && irishDate !== matcher.datePrefix) return false;
  }
  return Boolean(matcher.home || matcher.away);
}

export function overrideForFixture(fixture: any): TroyFixtureOverride | null {
  const id = fixtureId(fixture);
  if (id && TROY_FIXTURE_OVERRIDES[id]) return TROY_FIXTURE_OVERRIDES[id];
  return TROY_FIXTURE_OVERRIDE_MATCHERS.find((matcher) => matcherFits(fixture, matcher)) ?? null;
}

function kickoffsMatch(left: string | null, right: string | undefined): boolean {
  if (!left || !right) return false;
  return Math.abs(Date.parse(left) - Date.parse(right)) < 60_000;
}

export function applyTroyFixtureOverride(fixture: any): any {
  if (!fixture || typeof fixture !== "object") return fixture;
  const override = overrideForFixture(fixture);
  if (!override) {
    return {
      ...fixture,
      kickoff_confirmed: fixture.kickoff_confirmed === false || isPlaceholderKickoff(fixtureKickoffValue(fixture))
        ? false
        : fixture.kickoff_confirmed ?? true
    };
  }

  const currentKickoff = fixtureKickoffValue(fixture);
  const dateMatched = !override.kickoff || kickoffsMatch(currentKickoff, override.kickoff);
  const confirmedMatched = override.kickoff_confirmed === undefined || fixture.kickoff_confirmed === override.kickoff_confirmed;
  const providerConfirmed = fixture.kickoff_confirmed === true && !isPlaceholderKickoff(currentKickoff);
  if (dateMatched && (confirmedMatched || (override.kickoff_confirmed === false && providerConfirmed))) {
    return {
      ...fixture,
      kickoff_confirmed: providerConfirmed ? true : (override.kickoff_confirmed ?? fixture.kickoff_confirmed ?? !isPlaceholderKickoff(currentKickoff))
    };
  }

  const nextKickoff = override.kickoff ?? currentKickoff;
  return {
    ...fixture,
    date: nextKickoff,
    kickoff_at: nextKickoff,
    event_date: nextKickoff,
    time: fixture.time && typeof fixture.time === "object"
      ? { ...fixture.time, kickoff_at: nextKickoff, start_time: nextKickoff }
      : fixture.time,
    kickoff_confirmed: override.kickoff_confirmed ?? fixture.kickoff_confirmed ?? !isPlaceholderKickoff(nextKickoff)
  };
}

export function isTroyKickoffConfirmed(fixture: any): boolean {
  if (!fixture) return false;
  if (fixture.kickoff_confirmed === false) return false;
  if (isPlaceholderKickoff(fixtureKickoffValue(fixture))) return false;
  return fixture.kickoff_confirmed !== false;
}
