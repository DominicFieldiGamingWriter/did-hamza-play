import { normaliseFixtureStatus } from "./fixture-lifecycle";

const PLAYER_NAME = "Hamza Choudhury";

function normaliseTrackedPlayerName(value: any): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function incidentBelongsToPlayer(
  playerId: number,
  playerName: string,
  candidateId: any,
  candidateName: any
): boolean {
  const numericCandidateId = Number(candidateId);
  if (Number.isFinite(numericCandidateId) && numericCandidateId > 0 && numericCandidateId === playerId) {
    return true;
  }
  const trackedName = normaliseTrackedPlayerName(playerName);
  const incidentName = normaliseTrackedPlayerName(candidateName);
  return trackedName !== "" && incidentName !== "" && incidentName === trackedName;
}

function positivePlayerId(value: any): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function trackedPlayerNameMatches(playerName: string, candidateName: any): boolean {
  const tracked = normaliseTrackedPlayerName(playerName);
  const candidate = normaliseTrackedPlayerName(candidateName);
  if (!tracked || !candidate) return false;
  if (tracked === candidate) return true;

  const trackedParts = tracked.split(" ").filter(Boolean);
  const candidateParts = candidate.split(" ").filter(Boolean);
  if (trackedParts.length < 2 || candidateParts.length < 2) return false;

  const trackedLast = trackedParts[trackedParts.length - 1];
  const candidateLast = candidateParts[candidateParts.length - 1];
  if (trackedLast !== candidateLast) return false;

  const trackedFirst = trackedParts[0];
  const candidateFirst = candidateParts[0];
  if (candidateFirst.length === 1) return trackedFirst.startsWith(candidateFirst);
  if (trackedFirst.length === 1) return candidateFirst.startsWith(trackedFirst);
  return trackedFirst === candidateFirst;
}

export function contributionBelongsToPlayer(
  playerId: number,
  playerName: string,
  candidateIds: any[],
  candidateNames: any[]
): boolean {
  const ids = candidateIds
    .map((value) => positivePlayerId(value))
    .filter((id): id is number => id !== null);
  if (ids.some((id) => id === playerId)) return true;
  if (ids.length > 0) return false;
  return candidateNames.some((name) => trackedPlayerNameMatches(playerName, name));
}

export function goalIncidentBelongsToPlayer(playerId: number, playerName: string, incident: any): boolean {
  return contributionBelongsToPlayer(
    playerId,
    playerName,
    [incident?.player_id, incident?.player?.id],
    [
      incident?.player_name,
      incident?.player?.name,
      typeof incident?.player === "string" ? incident.player : null
    ]
  );
}

export function assistIncidentBelongsToPlayer(playerId: number, playerName: string, incident: any): boolean {
  return contributionBelongsToPlayer(
    playerId,
    playerName,
    [
      incident?.assist_id,
      incident?.assistant_id,
      incident?.assist_player_id,
      incident?.assist?.id,
      incident?.assistant?.id
    ],
    [
      incident?.assist_name,
      incident?.assistant_name,
      incident?.assist?.name,
      incident?.assistant?.name,
      typeof incident?.assist === "string" ? incident.assist : null,
      typeof incident?.assistant === "string" ? incident.assistant : null
    ]
  );
}

export type MatchGoal = {
  playerName: string;
  minute: number | null;
  assistName: string | null;
  isHome: boolean | null;
  ownGoal: boolean;
};

export type MatchCard = {
  playerName: string;
  minute: number | null;
  cardType: "yellow" | "red";
  isHome: boolean | null;
};

export type MatchRecord = {
  fixtureId: number;
  kickoffAt: string;
  slug: string;
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
  competition: string;
  teamType: "club" | "national" | "other";
  trackedTeamName: string;
  played: boolean;
  started: boolean;
  minutes: number | null;
  subbedOnMinute: number | null;
  subbedOffMinute: number | null;
  appearanceSummary: string;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  matchGoals: MatchGoal[];
  matchCards: MatchCard[];
  summary: string;
  hasAppearanceData: boolean;
  archiveVersion?: number;
  archivedAt?: string;
};

export const MATCH_ARCHIVE_VERSION = 3;

const FINAL_STATUSES = new Set([
  "finished",
  "fulltime",
  "ft",
  "afterextratime",
  "aet",
  "afterpenalties",
  "ap"
]);

export function currentSeasonStart(now = new Date()): Date {
  const year = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return new Date(Date.UTC(year, 6, 1));
}

export function currentSeasonLabel(now = new Date()): string {
  const startYear = currentSeasonStart(now).getUTCFullYear();
  return `${startYear}/${String(startYear + 1).slice(-2)}`;
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function fixtureIdOf(fixture: any): number {
  const id = Number(fixture?.id ?? fixture?.event_id ?? fixture?.fixtureId);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

export function kickoffOf(fixture: any): string | null {
  const value =
    fixture?.kickoffAt ??
    fixture?.kickoff_at ??
    fixture?.fixture_kickoff ??
    fixture?.time?.kickoff_at ??
    fixture?.time?.start_time ??
    fixture?.kickoff ??
    fixture?.event_date ??
    fixture?.date ??
    fixture?.start_time;
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}

export function teamNameOf(fixture: any, side: "home" | "away"): string {
  const team =
    fixture?.[side] ??
    fixture?.[`${side}_team`] ??
    fixture?.[`${side}Team`] ??
    fixture?.teams?.[side] ??
    null;
  const candidates = [
    typeof team === "string" ? team : null,
    team?.name,
    team?.team_name,
    team?.team?.name,
    fixture?.[`${side}_team_name`],
    fixture?.[`${side}_name`],
    fixture?.[`${side}Name`]
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

export function scoreOf(fixture: any, side: "home" | "away"): number | null {
  const value =
    fixture?.[`${side}Score`] ??
    fixture?.[`${side}_score`] ??
    fixture?.score?.[side] ??
    fixture?.scores?.[side] ??
    fixture?.[`${side}_team_score`];
  if (value === null || value === undefined || value === "") return null;
  const score = Number(value);
  return Number.isFinite(score) && score >= 0 ? score : null;
}

export function isInternationalFixture(fixture: any): boolean {
  if (teamTypeOf(fixture) === "national") return true;
  const names = [teamNameOf(fixture, "home"), teamNameOf(fixture, "away"), String(fixture?.trackedTeamName ?? fixture?.tracked_team_name ?? "")]
    .map((name) => name.trim().toLowerCase());
  if (names.some((name) => name === "bangladesh" || name.startsWith("bangladesh "))) return true;
  const competition = competitionOf(fixture).toLowerCase();
  return /\b(international|fifa|afc|saff|asian cup|world cup|nations league|friendly international)\b/.test(competition);
}

export function isClubFriendlyMatch(fixture: any): boolean {
  if (!fixture || isInternationalFixture(fixture)) return false;
  const competition = [
    competitionOf(fixture),
    fixture?.competition,
    fixture?.league_name,
    fixture?.competition_name,
    fixture?.league?.name
  ]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");
  return /\b(club friendlies|club friendly|friendlies|friendly|pre-?season|exhibition)\b/.test(competition);
}

export function competitionOf(fixture: any): string {
  const candidates = [
    fixture?.competition,
    fixture?.league?.name,
    fixture?.competition?.name,
    fixture?.tournament?.name,
    fixture?.league_name,
    fixture?.competition_name,
    fixture?.tournament_name,
    typeof fixture?.league === "string" ? fixture.league : null
  ];
  const name = candidates.find((value) => typeof value === "string" && value.trim());
  return typeof name === "string" ? name.trim() : "";
}

export function teamTypeOf(fixture: any): "club" | "national" | "other" {
  const type = String(
    fixture?.teamType ??
      fixture?.tracked_team_type ??
      fixture?.team_type ??
      fixture?.fixture_type ??
      ""
  )
    .trim()
    .toLowerCase();
  if (type === "national") return "national";
  if (type === "club") return "club";
  const names = [teamNameOf(fixture, "home"), teamNameOf(fixture, "away")].map((name) =>
    name.toLowerCase()
  );
  if (names.some((name) => name === "bangladesh" || name.startsWith("bangladesh "))) {
    return "national";
  }
  return type ? "other" : "club";
}

export function isFinalFixture(fixture: any): boolean {
  const status = normaliseFixtureStatus(fixture);
  return FINAL_STATUSES.has(status) && scoreOf(fixture, "home") !== null && scoreOf(fixture, "away") !== null;
}

export function matchSlug(record: {
  kickoffAt: string;
  homeName: string;
  awayName: string;
  fixtureId: number;
}): string {
  const date = record.kickoffAt.slice(0, 10);
  return `${date}-${slugify(record.homeName)}-vs-${slugify(record.awayName)}-${record.fixtureId}`;
}

function numericMinute(value: any): number | null {
  const minute = Number(value);
  return Number.isFinite(minute) && minute >= 0 ? minute : null;
}

function incidentType(incident: any): string {
  return String(
    incident?.type ?? incident?.event_type ?? incident?.incident_type ?? incident?.kind ?? ""
  )
    .trim()
    .toLowerCase();
}

function incidentPlayerName(incident: any): string {
  const candidates = [
    incident?.player_name,
    incident?.player?.name,
    typeof incident?.player === "string" ? incident.player : null
  ];
  const name = candidates.find((value) => typeof value === "string" && value.trim());
  return typeof name === "string" ? name.trim() : "Unknown player";
}

function incidentAssistName(incident: any): string | null {
  const candidates = [
    incident?.assist_name,
    incident?.assist?.name,
    incident?.assistant?.name,
    typeof incident?.assist === "string" ? incident.assist : null
  ];
  const name = candidates.find((value) => typeof value === "string" && value.trim());
  return typeof name === "string" ? name.trim() : null;
}

function isOwnGoal(incident: any): boolean {
  if (incident?.is_own_goal === true) return true;
  return [incident?.goal_type, incident?.goalType, incident?.subtype, incident?.type_name]
    .map((value) => String(value ?? "").toLowerCase().replace(/[-_ ]/g, ""))
    .some((value) => value.includes("owngoal"));
}

function isRedCard(incident: any): boolean {
  const signal = [incidentType(incident), incident?.card_type, incident?.subtype, incident?.type_name]
    .map((value) => String(value ?? "").toLowerCase())
    .join(" ");
  return signal.includes("red") || signal.includes("second");
}

export function matchLengthMinutes(fixture: any): number {
  const status = String(fixture?.status ?? fixture?.time?.status ?? fixture?.event_status ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (["afterextratime", "aet", "afterpenalties", "ap", "penaltyshootout"].includes(status)) {
    return 120;
  }
  return 90;
}

export function deriveMinutesFromAppearance(options: {
  played: boolean;
  started: boolean;
  subbedOnMinute: number | null;
  subbedOffMinute: number | null;
  sentOffMinute: number | null;
  matchLength: number;
  statsMinutes: number | null;
}): number | null {
  if (!options.played) return null;
  if (options.statsMinutes !== null) return options.statsMinutes;

  const endCandidates = [options.subbedOffMinute, options.sentOffMinute, options.matchLength]
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const endMinute = endCandidates.length > 0 ? Math.min(...endCandidates) : options.matchLength;

  if (options.started) return endMinute;
  if (options.subbedOnMinute !== null) return Math.max(0, endMinute - options.subbedOnMinute);
  return null;
}

export function formatAppearanceLabel(record: {
  played: boolean;
  started: boolean;
  minutes: number | null;
  subbedOnMinute: number | null;
  subbedOffMinute: number | null;
  appearanceSummary?: string;
}): string {
  const minutesText = record.minutes !== null ? `${record.minutes} mins` : "minutes not available";
  if (!record.played) {
    if (/not in the squad/i.test(record.appearanceSummary ?? "")) return "Not in the squad";
    return "Unused substitute";
  }
  if (record.started && record.subbedOffMinute !== null) {
    return `Started, subbed off · ${minutesText}`;
  }
  if (record.started) return `Started · ${minutesText}`;
  if (record.subbedOnMinute !== null) return `Came off the bench · ${minutesText}`;
  return `Played · ${minutesText}`;
}

function sentOffMinuteForPlayer(playerId: number, playerName: string, incidents: any[]): number | null {
  for (const incident of incidents) {
    if (!isCardIncident(incident) || !isRedCard(incident)) continue;
    const belongs = incidentBelongsToPlayer(
      playerId,
      playerName,
      incident?.player_id ?? incident?.player?.id,
      incident?.player_name ?? incident?.player?.name
    );
    if (!belongs) continue;
    const minute = numericMinute(incident?.minute);
    if (minute !== null) return minute;
  }
  return null;
}

function isCardIncident(incident: any): boolean {
  const type = incidentType(incident);
  return type.includes("card") || Boolean(incident?.card_type);
}

function isGoalIncident(incident: any): boolean {
  const type = incidentType(incident);
  return type === "goal" || type.includes("goal");
}

function playerIdFrom(value: any): number | null {
  const candidates = [value?.id, value?.player_id, value?.player?.id, value];
  for (const candidate of candidates) {
    const id = Number(candidate);
    if (Number.isSafeInteger(id) && id > 0) return id;
  }
  return null;
}

function walkLineupRole(node: any, playerId: number, context: "starting" | "substitute" | "other" = "other"): "starting" | "substitute" | "unknown" {
  if (!node || typeof node !== "object") return "unknown";
  if (Array.isArray(node)) {
    for (const item of node) {
      const role = walkLineupRole(item, playerId, context);
      if (role !== "unknown") return role;
    }
    return "unknown";
  }
  if (playerIdFrom(node) === playerId) {
    if (context === "starting" || node?.is_starter === true || node?.starter === true) return "starting";
    if (context === "substitute" || node?.is_substitute === true || node?.substitute === true) return "substitute";
  }
  for (const [key, child] of Object.entries(node)) {
    if (!child || typeof child !== "object") continue;
    const normalised = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    const nextContext =
      normalised.includes("start") || normalised === "players" || normalised.includes("xi")
        ? "starting"
        : normalised.includes("sub") || normalised.includes("bench")
          ? "substitute"
          : context;
    const role = walkLineupRole(child, playerId, nextContext);
    if (role !== "unknown") return role;
  }
  return "unknown";
}

function findPlayerStatsRecord(node: any, playerId: number): any | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findPlayerStatsRecord(item, playerId);
      if (found) return found;
    }
    return null;
  }
  if (playerIdFrom(node) === playerId || playerIdFrom(node?.player) === playerId) return node;
  for (const child of Object.values(node)) {
    if (child && typeof child === "object") {
      const found = findPlayerStatsRecord(child, playerId);
      if (found) return found;
    }
  }
  return null;
}

export function minutesFromStats(playerId: number, playerStats: any): number | null {
  const record = findPlayerStatsRecord(playerStats, playerId);
  if (!record) return null;
  const candidates = [
    record?.minutes,
    record?.minutes_played,
    record?.played_minutes,
    record?.games?.minutes,
    record?.stats?.minutes,
    record?.statistics?.minutes,
    record?.statistics?.[0]?.minutes,
    record?.statistics?.[0]?.games?.minutes
  ];
  for (const candidate of candidates) {
    const minutes = Number(candidate);
    if (Number.isFinite(minutes) && minutes > 0 && minutes <= 130) return minutes;
  }
  return null;
}

function compactGoals(incidents: any[]): MatchGoal[] {
  return incidents
    .filter(isGoalIncident)
    .map((incident) => ({
      playerName: incidentPlayerName(incident),
      minute: numericMinute(incident?.minute),
      assistName: incidentAssistName(incident),
      isHome: incident?.is_home === true ? true : incident?.is_home === false ? false : null,
      ownGoal: isOwnGoal(incident)
    }))
    .sort((a, b) => (a.minute ?? 999) - (b.minute ?? 999));
}

function compactCards(incidents: any[]): MatchCard[] {
  return incidents
    .filter(isCardIncident)
    .map((incident) => ({
      playerName: incidentPlayerName(incident),
      minute: numericMinute(incident?.minute),
      cardType: isRedCard(incident) ? "red" as const : "yellow" as const,
      isHome: incident?.is_home === true ? true : incident?.is_home === false ? false : null
    }))
    .sort((a, b) => (a.minute ?? 999) - (b.minute ?? 999));
}

function appearanceFromStoredFixture(fixture: any): {
  played: boolean;
  started: boolean;
  minutes: number | null;
  subbedOnMinute: number | null;
  subbedOffMinute: number | null;
  appearanceSummary: string;
  hasAppearanceData: boolean;
} | null {
  const status = fixture?.player_status ?? fixture?.playerStatus ?? null;
  const appearance = status?.appearance ?? fixture?.appearance ?? null;
  if (!status && !appearance) return null;
  const played = status?.played === true || appearance?.played === true;
  const summary = String(appearance?.summary ?? status?.summary ?? "").trim();
  if (!summary && status?.played !== true && status?.played !== false) return null;
  const started = appearance?.started === true;
  const subbedOnMinute = numericMinute(appearance?.subbed_on_minute ?? appearance?.subbedOnMinute);
  const subbedOffMinute = numericMinute(appearance?.subbed_off_minute ?? appearance?.subbedOffMinute);
  const minutes = deriveMinutesFromAppearance({
    played,
    started,
    subbedOnMinute,
    subbedOffMinute,
    sentOffMinute: null,
    matchLength: matchLengthMinutes(fixture),
    statsMinutes: numericMinute(appearance?.minutes)
  });
  return {
    played,
    started,
    minutes,
    subbedOnMinute,
    subbedOffMinute,
    appearanceSummary: formatAppearanceLabel({
      played,
      started,
      minutes,
      subbedOnMinute,
      subbedOffMinute,
      appearanceSummary: summary
    }),
    hasAppearanceData: true
  };
}

export function appearanceFromMatchData(options: {
  playerId: number;
  playerName?: string;
  fixture: any;
  lineups?: any;
  playerStats?: any;
  incidents?: any[];
}): {
  played: boolean;
  started: boolean;
  minutes: number | null;
  subbedOnMinute: number | null;
  subbedOffMinute: number | null;
  appearanceSummary: string;
  hasAppearanceData: boolean;
} {
  const stored = appearanceFromStoredFixture(options.fixture);
  if (stored) return stored;

  const playerName = options.playerName ?? PLAYER_NAME;
  const incidents: any[] = Array.isArray(options.incidents)
    ? options.incidents
    : Array.isArray(options.fixture?.incidents)
      ? options.fixture.incidents
      : [];
  const lineupRole = walkLineupRole(options.lineups ?? options.fixture?.lineup_data, options.playerId);
  const minutes = minutesFromStats(options.playerId, options.playerStats);
  const subbedOn = incidents.find((incident) => {
    const type = incidentType(incident);
    if (!type.includes("substitution") && type !== "subst") return false;
    return (
      Number(incident?.player_in_id ?? incident?.player_in?.id) === options.playerId ||
      incidentBelongsToPlayer(options.playerId, playerName, incident?.player_in_id, incident?.player_in_name ?? incident?.player_in?.name)
    );
  });
  const subbedOff = incidents.find((incident) => {
    const type = incidentType(incident);
    if (!type.includes("substitution") && type !== "subst") return false;
    return (
      Number(incident?.player_out_id ?? incident?.player_out?.id) === options.playerId ||
      incidentBelongsToPlayer(options.playerId, playerName, incident?.player_out_id, incident?.player_out_name ?? incident?.player_out?.name)
    );
  });
  const started = lineupRole === "starting";
  const played = started || Boolean(subbedOn) || (minutes !== null && minutes > 0);
  const hasLineup = Boolean(options.lineups ?? options.fixture?.lineup_data);
  const hasAppearanceData = hasLineup || minutes !== null || Boolean(subbedOn) || Boolean(subbedOff) || incidents.length > 0;
  const subbedOnMinute = numericMinute(subbedOn?.minute);
  const subbedOffMinute = numericMinute(subbedOff?.minute);
  const sentOffMinute = sentOffMinuteForPlayer(options.playerId, playerName, incidents);
  const derivedMinutes = deriveMinutesFromAppearance({
    played,
    started,
    subbedOnMinute,
    subbedOffMinute,
    sentOffMinute,
    matchLength: matchLengthMinutes(options.fixture),
    statsMinutes: minutes
  });
  const unused = !played && lineupRole === "substitute";
  const omitted = !played && hasLineup && lineupRole !== "substitute";

  return {
    played,
    started,
    minutes: derivedMinutes,
    subbedOnMinute,
    subbedOffMinute,
    appearanceSummary: formatAppearanceLabel({
      played,
      started,
      minutes: derivedMinutes,
      subbedOnMinute,
      subbedOffMinute,
      appearanceSummary: omitted ? "Not in the squad" : unused ? "Unused substitute" : undefined
    }),
    hasAppearanceData
  };
}

function playerGoalsAndAssists(playerId: number, playerName: string, incidents: any[]) {
  const goals = incidents.filter((incident) => {
    if (!isGoalIncident(incident) || isOwnGoal(incident)) return false;
    return goalIncidentBelongsToPlayer(playerId, playerName, incident);
  }).length;
  const assists = incidents.filter((incident) => {
    if (!isGoalIncident(incident)) return false;
    return assistIncidentBelongsToPlayer(playerId, playerName, incident);
  }).length;
  return { goals, assists };
}

function playerCards(playerId: number, playerName: string, incidents: any[]) {
  let yellowCards = 0;
  let redCards = 0;
  for (const incident of incidents) {
    if (!isCardIncident(incident)) continue;
    const belongs = incidentBelongsToPlayer(
      playerId,
      playerName,
      incident?.player_id ?? incident?.player?.id,
      incident?.player_name ?? incident?.player?.name
    );
    if (!belongs) continue;
    if (isRedCard(incident)) redCards += 1;
    else yellowCards += 1;
  }
  return { yellowCards, redCards };
}

export function buildMatchSummary(record: Omit<MatchRecord, "summary" | "slug"> & { slug?: string }): string {
  const date = formatMatchDate(record.kickoffAt);
  const score =
    record.homeScore !== null && record.awayScore !== null
      ? `${record.homeScore}–${record.awayScore}`
      : "a completed match";
  const competition = record.competition ? ` in the ${record.competition}` : "";
  const appearance = record.played
    ? record.started
      ? `Hamza Choudhury started${record.minutes !== null ? ` and played ${record.minutes} minutes` : ""}`
      : `Hamza Choudhury came on as a substitute${record.minutes !== null ? ` and played ${record.minutes} minutes` : ""}`
    : /not in the squad/i.test(record.appearanceSummary)
      ? "Hamza Choudhury was not in the squad"
      : /unused substitute/i.test(record.appearanceSummary)
        ? "Hamza Choudhury was an unused substitute"
        : "Hamza Choudhury did not play";
  const extras = [
    record.goals > 0 ? `${record.goals} goal${record.goals === 1 ? "" : "s"}` : null,
    record.assists > 0 ? `${record.assists} assist${record.assists === 1 ? "" : "s"}` : null,
    record.yellowCards > 0 ? `${record.yellowCards} yellow card${record.yellowCards === 1 ? "" : "s"}` : null,
    record.redCards > 0 ? `${record.redCards} red card${record.redCards === 1 ? "" : "s"}` : null
  ].filter(Boolean);
  const extraText = extras.length > 0 ? ` He recorded ${extras.join(", ")}.` : "";
  return `${record.homeName} ${score} ${record.awayName} on ${date}${competition}. ${appearance}.${extraText}`;
}

export function formatMatchDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/London"
  }).format(parsed);
}

export function matchScoreline(match: {
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
}): string {
  const score =
    match.homeScore !== null && match.awayScore !== null
      ? `${match.homeScore}–${match.awayScore}`
      : "vs";
  return `${match.homeName} ${score} ${match.awayName}`;
}

export function matchPageHeading(match: {
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
}): string {
  return `Did Hamza Choudhury play? ${matchScoreline(match)}`;
}

export function neighboringMatches(
  matches: MatchRecord[],
  slug: string
): { previous: MatchRecord | null; next: MatchRecord | null } {
  const ordered = sortMatchesNewestFirst(matches);
  const index = ordered.findIndex((match) => match.slug === slug);
  if (index < 0) return { previous: null, next: null };
  return {
    previous: ordered[index + 1] ?? null,
    next: ordered[index - 1] ?? null
  };
}

export function relatedMatches(
  matches: MatchRecord[],
  current: MatchRecord,
  limit = 3
): MatchRecord[] {
  const { previous, next } = neighboringMatches(matches, current.slug);
  const excluded = new Set(
    [current.slug, previous?.slug, next?.slug].filter((value): value is string => Boolean(value))
  );
  const others = matches.filter((match) => !excluded.has(match.slug));
  const sameCompetition = current.competition
    ? others.filter((match) => match.competition === current.competition)
    : [];
  const pool = sameCompetition.length >= 2 ? sameCompetition : others;
  return [...pool]
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.kickoffAt) - Date.parse(current.kickoffAt)) -
        Math.abs(Date.parse(b.kickoffAt) - Date.parse(current.kickoffAt))
    )
    .slice(0, Math.max(0, limit));
}

export function hasEnoughMatchData(record: Partial<MatchRecord> | null | undefined): record is MatchRecord {
  if (!record) return false;
  return Boolean(
    record.fixtureId &&
      record.kickoffAt &&
      record.homeName &&
      record.awayName &&
      record.slug &&
      record.hasAppearanceData &&
      record.appearanceSummary
  );
}

export function buildMatchRecord(options: {
  fixture: any;
  playerId: number;
  playerName?: string;
  lineups?: any;
  playerStats?: any;
  incidents?: any[];
}): MatchRecord | null {
  const fixture = options.fixture;
  const fixtureId = fixtureIdOf(fixture);
  const kickoffAt = kickoffOf(fixture);
  const homeName = teamNameOf(fixture, "home");
  const awayName = teamNameOf(fixture, "away");
  if (!fixtureId || !kickoffAt || !homeName || !awayName) return null;
  if (isClubFriendlyMatch(fixture)) return null;
  if (!isFinalFixture(fixture)) return null;

  const incidents = Array.isArray(options.incidents)
    ? options.incidents
    : Array.isArray(fixture?.incidents)
      ? fixture.incidents
      : [];
  const appearance = appearanceFromMatchData({
    playerId: options.playerId,
    playerName: options.playerName,
    fixture,
    lineups: options.lineups,
    playerStats: options.playerStats,
    incidents
  });
  if (!appearance.hasAppearanceData) return null;

  const matchGoals = compactGoals(incidents);
  const matchCards = compactCards(incidents);
  const contribution = playerGoalsAndAssists(options.playerId, options.playerName ?? PLAYER_NAME, incidents);
  const cards = playerCards(options.playerId, options.playerName ?? PLAYER_NAME, incidents);
  const trackedTeamName =
    String(fixture?.tracked_team_name ?? fixture?.team_name ?? "").trim() ||
    (teamTypeOf(fixture) === "national" ? "Bangladesh" : homeName);

  const base = {
    fixtureId,
    kickoffAt,
    homeName,
    awayName,
    homeScore: scoreOf(fixture, "home"),
    awayScore: scoreOf(fixture, "away"),
    competition: competitionOf(fixture),
    teamType: teamTypeOf(fixture),
    trackedTeamName,
    played: appearance.played,
    started: appearance.started,
    minutes: appearance.minutes,
    subbedOnMinute: appearance.subbedOnMinute,
    subbedOffMinute: appearance.subbedOffMinute,
    appearanceSummary: appearance.appearanceSummary,
    goals: contribution.goals,
    assists: contribution.assists,
    yellowCards: cards.yellowCards,
    redCards: cards.redCards,
    matchGoals,
    matchCards,
    hasAppearanceData: appearance.hasAppearanceData
  };

  const record: MatchRecord = {
    ...base,
    slug: matchSlug({ ...base, fixtureId }),
    summary: "",
    archiveVersion: MATCH_ARCHIVE_VERSION
  };
  record.summary = buildMatchSummary(record);
  return hasEnoughMatchData(record) ? record : null;
}

export function normalizeMatchRecord(record: MatchRecord): MatchRecord {
  const minutes = record.played
    ? deriveMinutesFromAppearance({
        played: record.played,
        started: record.started,
        subbedOnMinute: record.subbedOnMinute,
        subbedOffMinute: record.subbedOffMinute,
        sentOffMinute: null,
        matchLength: 90,
        statsMinutes: record.minutes
      })
    : null;
  const next = {
    ...record,
    minutes: record.played ? (record.minutes ?? minutes) : null,
    archiveVersion: record.archiveVersion
  };
  next.appearanceSummary = formatAppearanceLabel(next);
  next.summary = buildMatchSummary(next);
  return next;
}

export function parseStoredMatchRecord(value: any): MatchRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as MatchRecord;
  if (!record.slug && record.kickoffAt && record.homeName && record.awayName && record.fixtureId) {
    record.slug = matchSlug(record);
  }
  if (!hasEnoughMatchData({ ...record, summary: record.summary || "pending", appearanceSummary: record.appearanceSummary || "pending" })) {
    return null;
  }
  return normalizeMatchRecord(record);
}

export type SeasonStats = {
  seasonLabel: string;
  matchesTracked: number;
  appearances: number;
  starts: number;
  unusedBench: number;
  missedSquad: number;
  minutes: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  clubAppearances: number;
  nationalAppearances: number;
};

export function buildSeasonStats(matches: MatchRecord[], now = new Date()): SeasonStats {
  const start = currentSeasonStart(now).getTime();
  const seasonMatches = matches.filter((match) => Date.parse(match.kickoffAt) >= start);
  const stats: SeasonStats = {
    seasonLabel: currentSeasonLabel(now),
    matchesTracked: seasonMatches.length,
    appearances: 0,
    starts: 0,
    unusedBench: 0,
    missedSquad: 0,
    minutes: 0,
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    clubAppearances: 0,
    nationalAppearances: 0
  };

  for (const match of seasonMatches) {
    if (match.played) {
      stats.appearances += 1;
      if (match.teamType === "national") stats.nationalAppearances += 1;
      else stats.clubAppearances += 1;
    }
    if (match.started) stats.starts += 1;
    if (!match.played && /didn't come on|unused substitute/i.test(match.appearanceSummary)) stats.unusedBench += 1;
    if (!match.played && /not in the squad/i.test(match.appearanceSummary)) stats.missedSquad += 1;
    stats.minutes += match.minutes ?? 0;
    stats.goals += match.goals;
    stats.assists += match.assists;
    stats.yellowCards += match.yellowCards;
    stats.redCards += match.redCards;
  }
  return stats;
}

export function sortMatchesNewestFirst(matches: MatchRecord[]): MatchRecord[] {
  return [...matches].sort((a, b) => Date.parse(b.kickoffAt) - Date.parse(a.kickoffAt));
}

export function matchRecordKey(record: Pick<MatchRecord, "fixtureId" | "kickoffAt">): string {
  return `${record.fixtureId}:${record.kickoffAt}`;
}

function archiveTimestamp(record: MatchRecord): number {
  const stamped = typeof record.archivedAt === "string" ? Date.parse(record.archivedAt) : NaN;
  return Number.isFinite(stamped) ? stamped : 0;
}

function archiveCompleteness(record: MatchRecord): number {
  return (record.archiveVersion ?? 0) * 10
    + (record.minutes != null ? 2 : 0)
    + (String(record.competition ?? "").trim() ? 1 : 0);
}

export function preferNewerMatchRecord(current: MatchRecord, incoming: MatchRecord): MatchRecord {
  const currentTime = archiveTimestamp(current);
  const incomingTime = archiveTimestamp(incoming);
  if (currentTime !== incomingTime) return incomingTime > currentTime ? incoming : current;
  return archiveCompleteness(incoming) > archiveCompleteness(current) ? incoming : current;
}

export function uniqueMatches(matches: MatchRecord[]): MatchRecord[] {
  const byFixture = new Map<number, MatchRecord>();
  for (const match of matches) {
    const existing = byFixture.get(match.fixtureId);
    byFixture.set(match.fixtureId, existing ? preferNewerMatchRecord(existing, match) : match);
  }
  return sortMatchesNewestFirst([...byFixture.values()]);
}

export function replaceMatchRecord(records: MatchRecord[], incoming: MatchRecord): MatchRecord[] {
  return uniqueMatches([...records, incoming]);
}

export function competitionLabel(record: { competition?: string | null } | null | undefined): string {
  return String(record?.competition ?? "").trim();
}

export function archiveRecordNeedsAppearanceRefresh(record: MatchRecord | null | undefined): boolean {
  if (!record) return true;
  if (record.archiveVersion !== MATCH_ARCHIVE_VERSION) return true;
  return Boolean(record.played && record.minutes == null);
}

export function archiveRecordNeedsRefresh(record: MatchRecord | null | undefined): boolean {
  return archiveRecordNeedsAppearanceRefresh(record) || !competitionLabel(record);
}

export function applyCompetitionToMatchRecord(record: MatchRecord, competition: string): MatchRecord {
  const name = String(competition ?? "").trim();
  if (!name || competitionLabel(record) === name) return record;
  const next: MatchRecord = {
    ...record,
    competition: name
  };
  next.summary = buildMatchSummary(next);
  return next;
}

export function preferStoredMatchCompetition(
  stored: MatchRecord,
  latest: MatchRecord | null | undefined
): MatchRecord {
  if (competitionLabel(stored)) return stored;
  if (!latest || matchRecordKey(stored) !== matchRecordKey(latest)) return stored;
  return applyCompetitionToMatchRecord(stored, competitionLabel(latest));
}

export function mergeLatestFixtureRecord(
  existing: MatchRecord | undefined,
  latest: MatchRecord
): MatchRecord {
  if (!existing || matchRecordKey(existing) !== matchRecordKey(latest)) return latest;
  if (archiveRecordNeedsAppearanceRefresh(existing)) {
    return applyCompetitionToMatchRecord(
      latest,
      competitionLabel(latest) || competitionLabel(existing)
    );
  }
  return applyCompetitionToMatchRecord(
    existing,
    competitionLabel(existing) || competitionLabel(latest)
  );
}
