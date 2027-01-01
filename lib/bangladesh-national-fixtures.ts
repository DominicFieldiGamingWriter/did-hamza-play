const HAMZA_PLAYER_ID = 6135;
const BANGLADESH_TEAM_ID = 672;

type VerifiedAppearance = {
  played: boolean;
  started: boolean;
  minutes: number | null;
  summary: string;
};

type VerifiedIncident = {
  type: string;
  minute: number | null;
  is_home: boolean | null;
  player?: { id?: number; name: string };
  assist?: { name: string } | null;
  player_in?: { name: string };
  player_out?: { name: string };
  added_time?: number;
};

export type VerifiedNationalFixture = {
  id: number;
  date: string;
  event_date: string;
  kickoff_at: string;
  home: { id: number; name: string };
  away: { id: number; name: string };
  home_team: { id: number; name: string };
  away_team: { id: number; name: string };
  home_score: number | null;
  away_score: number | null;
  status: "finished" | "upcoming";
  league_name: string;
  competition: string;
  round_label?: string;
  tracked_team_id: number;
  tracked_team_name: string;
  tracked_team_type: "national";
  fixture_source: string;
  source_url: string;
  is_fallback_fixture: true;
  incidents: VerifiedIncident[];
  player_status: {
    played: boolean;
    appearance: {
      started: boolean;
      minutes: number | null;
      summary: string;
    };
  };
};

function team(name: string, id = 0) {
  return { id: name === "Bangladesh" ? BANGLADESH_TEAM_ID : id, name };
}

function startedAppearance(minutes = 90): VerifiedAppearance {
  return {
    played: true,
    started: true,
    minutes,
    summary: `Started · ${minutes} mins`
  };
}

function missedSquad(): VerifiedAppearance {
  return {
    played: false,
    started: false,
    minutes: null,
    summary: "Not in the squad"
  };
}

function finishedFixture(options: {
  id: number;
  kickoffAt: string;
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  competition: string;
  roundLabel?: string;
  sourceUrl: string;
  appearance: VerifiedAppearance;
  incidents: VerifiedIncident[];
}): VerifiedNationalFixture {
  const home = team(options.home);
  const away = team(options.away);
  return {
    id: options.id,
    date: options.kickoffAt,
    event_date: options.kickoffAt,
    kickoff_at: options.kickoffAt,
    home,
    away,
    home_team: home,
    away_team: away,
    home_score: options.homeScore,
    away_score: options.awayScore,
    status: "finished",
    league_name: options.competition,
    competition: options.competition,
    round_label: options.roundLabel,
    tracked_team_id: BANGLADESH_TEAM_ID,
    tracked_team_name: "Bangladesh",
    tracked_team_type: "national",
    fixture_source: "verified_senior_international_fallback",
    source_url: options.sourceUrl,
    is_fallback_fixture: true,
    incidents: options.incidents,
    player_status: {
      played: options.appearance.played,
      appearance: {
        started: options.appearance.started,
        minutes: options.appearance.minutes,
        summary: options.appearance.summary
      }
    }
  };
}

function goal(
  minute: number,
  isHome: boolean,
  playerName: string,
  assistName?: string | null,
  playerId?: number
): VerifiedIncident {
  return {
    type: "goal",
    minute,
    is_home: isHome,
    player: playerId ? { id: playerId, name: playerName } : { name: playerName },
    assist: assistName ? { name: assistName } : null
  };
}

// BSD covers Bangladesh friendlies, but not the SAFF Championship or FIFA ASEAN Cup.
// These senior 2026/27 results are verified against Transfermarkt, FotMob and official
// SAFF reports, and are used only when BSD has not returned the same fixture.
const VERIFIED_FINISHED_FIXTURES: VerifiedNationalFixture[] = [
  finishedFixture({
    id: 5035643,
    kickoffAt: "2026-09-25T09:00:00.000Z",
    home: "Bangladesh",
    away: "Malaysia",
    homeScore: 0,
    awayScore: 3,
    competition: "FIFA ASEAN Cup Division 1",
    roundLabel: "Group A",
    sourceUrl: "https://www.transfermarkt.com/spiel/index/spielbericht/5035643",
    appearance: startedAppearance(90),
    incidents: [
      goal(18, false, "Arif Aiman", "Nooa Laine"),
      goal(38, false, "Arif Aiman", "Stuart Wilkin"),
      goal(53, false, "Bergson", "La'Vere Corbin-Ong")
    ]
  }),
  finishedFixture({
    id: 5035647,
    kickoffAt: "2026-09-28T09:00:00.000Z",
    home: "Singapore",
    away: "Bangladesh",
    homeScore: 1,
    awayScore: 0,
    competition: "FIFA ASEAN Cup Division 1",
    roundLabel: "Group A",
    sourceUrl: "https://www.transfermarkt.com/bangladesh_singapore/index/spielbericht/5035647",
    appearance: startedAppearance(90),
    incidents: [
      goal(35, true, "Harhys Stewart", "Nur Adam Abdullah")
    ]
  }),
  finishedFixture({
    id: 5035651,
    kickoffAt: "2026-10-01T12:30:00.000Z",
    home: "Indonesia",
    away: "Bangladesh",
    homeScore: 9,
    awayScore: 2,
    competition: "FIFA ASEAN Cup Division 1",
    roundLabel: "Group A",
    sourceUrl: "https://www.transfermarkt.com/bangladesh_indonesia/index/spielbericht/5035651",
    appearance: startedAppearance(90),
    incidents: [
      goal(11, true, "Mitchell Baker", "Ole Romeny"),
      goal(20, true, "Mitchell Baker"),
      goal(32, true, "Rizky Ridho"),
      goal(36, false, "Sahariar Emon"),
      goal(37, true, "Mitchell Baker", "Ole Romeny"),
      goal(42, true, "Mitchell Baker", "Justin Hubner"),
      goal(45, true, "Justin Hubner", "Calvin Verdonk"),
      goal(90, true, "Luke Vickery", "Ole Romeny"),
      goal(90, false, "Farhaan Ali Wahid", "Rakib Hossain"),
      goal(90, true, "Kevin Diks", "Elkan Baggott"),
      goal(90, true, "Mitchell Baker", "Ole Romeny")
    ]
  }),
  finishedFixture({
    id: 5109327,
    kickoffAt: "2026-11-05T14:00:00.000Z",
    home: "Bhutan",
    away: "Bangladesh",
    homeScore: 0,
    awayScore: 1,
    competition: "SAFF Championship",
    roundLabel: "Group A",
    sourceUrl: "https://www.transfermarkt.com/bhutan_bangladesh/index/spielbericht/5109327",
    appearance: missedSquad(),
    incidents: [
      goal(69, false, "Mohammad Ibrahim")
    ]
  }),
  finishedFixture({
    id: 5109331,
    kickoffAt: "2026-11-11T14:00:00.000Z",
    home: "Bangladesh",
    away: "Sri Lanka",
    homeScore: 4,
    awayScore: 0,
    competition: "SAFF Championship",
    roundLabel: "Group A",
    sourceUrl: "https://www.transfermarkt.com/bangladesh_sri-lanka/index/spielbericht/5109331",
    appearance: startedAppearance(90),
    incidents: [
      goal(9, true, "Shamit Shome"),
      goal(45, true, "Hamza Choudhury", null, HAMZA_PLAYER_ID),
      goal(52, true, "Farhaan Ali Wahid", "Shamit Shome"),
      goal(87, true, "Rakib Hossain", "Shamit Shome")
    ]
  }),
  finishedFixture({
    id: 5137082,
    kickoffAt: "2026-11-14T14:30:00.000Z",
    home: "Bangladesh",
    away: "Pakistan",
    homeScore: 0,
    awayScore: 1,
    competition: "SAFF Championship",
    roundLabel: "Semi-finals",
    sourceUrl: "https://saffederation.org/wp-content/uploads/2026/11/8-MATCH_REPORT-8-BANGLADESH-vs-PAKISTAN.pdf",
    appearance: startedAppearance(90),
    incidents: [
      { type: "substitution", minute: 62, is_home: true, player_in: { name: "Mohammad Ibrahim" }, player_out: { name: "Shuki Itofusa" } },
      { type: "substitution", minute: 62, is_home: false, player_in: { name: "Najeeb Ullah" }, player_out: { name: "Mckeal Aroon Abdullah" } },
      { type: "substitution", minute: 74, is_home: false, player_in: { name: "Mohammad Hayyaan Khattak" }, player_out: { name: "Ali Uzair Mahmood" } },
      { type: "substitution", minute: 76, is_home: true, player_in: { name: "Bishwanath Ghosh" }, player_out: { name: "Md Rahmat Mia" } },
      goal(86, false, "Abdul Samad Shahzad", "Mohammad Hayyaan Khattak"),
      { type: "substitution", minute: 90, is_home: true, player_in: { name: "Fahamedul Islam" }, player_out: { name: "Zayyan Ahmed" }, added_time: 4 },
      { type: "substitution", minute: 90, is_home: true, player_in: { name: "Md Foysal Ahmed Fahim" }, player_out: { name: "Farhaan Ali Wahid" }, added_time: 4 },
      { type: "substitution", minute: 90, is_home: true, player_in: { name: "Jamal Bhuiyan" }, player_out: { name: "Syed Quazem Kirmanee Shah" }, added_time: 4 }
    ]
  })
];

// No senior Bangladesh fixture is currently scheduled. Keep the hook so a later
// verified upcoming match can appear in the existing upcoming and next-match UI.
const VERIFIED_UPCOMING_FIXTURES: VerifiedNationalFixture[] = [];

function normaliseTeamName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function fixtureTeamName(fixture: any, side: "home" | "away"): string {
  const teamValue = fixture?.[side] ?? fixture?.[`${side}_team`] ?? fixture?.[`${side}Team`];
  if (typeof teamValue === "string") return teamValue;
  return String(teamValue?.name ?? fixture?.[`${side}_team_name`] ?? fixture?.[`${side}_name`] ?? "");
}

function fixtureKickoffMs(fixture: any): number {
  const value = fixture?.kickoff_at ?? fixture?.event_date ?? fixture?.date ?? fixture?.kickoffAt;
  const timestamp = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function nationalFixtureMatchKey(fixture: any): string {
  const home = normaliseTeamName(fixtureTeamName(fixture, "home"));
  const away = normaliseTeamName(fixtureTeamName(fixture, "away"));
  const day = fixtureKickoffMs(fixture) > 0
    ? new Date(fixtureKickoffMs(fixture)).toISOString().slice(0, 10)
    : "";
  if (!home || !away || !day) return "";
  return `${day}|${[home, away].sort().join("|")}`;
}

export function isVerifiedNationalFallbackFixture(fixture: any): boolean {
  return fixture?.is_fallback_fixture === true ||
    fixture?.fixture_source === "verified_senior_international_fallback" ||
    fixture?.fixture_source === "official_saff_match_report_fallback";
}

export function getVerifiedBangladeshFinishedFixtures(seasonStartMs = 0): VerifiedNationalFixture[] {
  return VERIFIED_FINISHED_FIXTURES
    .filter((fixture) => fixtureKickoffMs(fixture) >= seasonStartMs)
    .sort((a, b) => fixtureKickoffMs(b) - fixtureKickoffMs(a));
}

export function getVerifiedBangladeshUpcomingFixtures(nowMs = Date.now()): VerifiedNationalFixture[] {
  return VERIFIED_UPCOMING_FIXTURES
    .filter((fixture) => fixtureKickoffMs(fixture) > nowMs)
    .sort((a, b) => fixtureKickoffMs(a) - fixtureKickoffMs(b));
}

export function mergeNationalFixtures(primary: any[], fallback: any[]): any[] {
  const merged = [...(Array.isArray(primary) ? primary : [])];
  const seen = new Set(merged.map(nationalFixtureMatchKey).filter(Boolean));
  for (const fixture of Array.isArray(fallback) ? fallback : []) {
    const key = nationalFixtureMatchKey(fixture);
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    merged.push(fixture);
  }
  return merged;
}

export function latestVerifiedBangladeshFinishedFixture(nowMs = Date.now()): VerifiedNationalFixture | null {
  return getVerifiedBangladeshFinishedFixtures().find((fixture) => fixtureKickoffMs(fixture) <= nowMs) ?? null;
}
