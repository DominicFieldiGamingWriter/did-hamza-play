const HAMZA_SITE_URL = "https://www.didhamzaplay.com/";

const FINAL_STATUSES = new Set(["finished", "complete", "completed", "fulltime", "ft", "afterextratime", "aet", "afterpenalties", "ap"]);

// Keep these small pure checks aligned with lib/fixture-lifecycle.ts. This
// module is also imported directly by Node's strip-types test runner.
function fixtureStatus(fixture: FixtureLike): string {
  return String(fixture?.status ?? fixture?.time?.status ?? fixture?.event_status ?? "")
    .trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function fixtureKickoff(fixture: FixtureLike): string | null {
  const value = fixture?.kickoff_at ?? fixture?.fixture_kickoff ?? fixture?.time?.kickoff_at ??
    fixture?.time?.start_time ?? fixture?.kickoff ?? fixture?.event_date ?? fixture?.date ?? fixture?.start_time;
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
}

function isConfirmedFinalFixture(fixture: FixtureLike, expectedId?: number): boolean {
  const id = fixtureId(fixture);
  if (expectedId && id !== expectedId) return false;
  const homeValue = fixture?.home_score ?? fixture?.score?.home ?? fixture?.scores?.home ?? fixture?.home_team_score;
  const awayValue = fixture?.away_score ?? fixture?.score?.away ?? fixture?.scores?.away ?? fixture?.away_team_score;
  if (homeValue === null || homeValue === undefined || homeValue === "" ||
      awayValue === null || awayValue === undefined || awayValue === "") return false;
  const home = Number(homeValue);
  const away = Number(awayValue);
  return FINAL_STATUSES.has(fixtureStatus(fixture)) &&
    Number.isFinite(home) && home >= 0 && Number.isFinite(away) && away >= 0;
}

type FixtureLike = Record<string, any> | null | undefined;

function fixtureId(fixture: FixtureLike): number {
  const id = Number(fixture?.id ?? fixture?.event_id);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

/**
 * Returns true only when a known previous result is replaced by a different
 * fixture instance which has a valid, confirmed final score.
 *
 * Requiring an existing fixture prevents an initial data load from back-posting
 * an old match when this feature is first enabled.
 */
export function isNewConfirmedFixture(previousFixture: FixtureLike, nextFixture: FixtureLike): boolean {
  const nextId = fixtureId(nextFixture);
  const previousId = fixtureId(previousFixture);
  const nextKickoff = fixtureKickoff(nextFixture);

  if (!nextId || !previousId || !nextKickoff || !isConfirmedFinalFixture(nextFixture, nextId)) {
    return false;
  }

  if (nextId !== previousId) {
    return true;
  }

  const previousKickoff = fixtureKickoff(previousFixture);
  if (!previousKickoff) {
    return false;
  }

  return Math.abs(Date.parse(nextKickoff) - Date.parse(previousKickoff)) >= 60_000;
}

function teamName(fixture: Record<string, any>, side: "home" | "away"): string {
  const value = fixture?.[side]?.name ??
    fixture?.[side === "home" ? "home_team" : "away_team"]?.name ??
    fixture?.[side === "home" ? "home_team_name" : "away_team_name"];
  return typeof value === "string" && value.trim() ? value.trim() : (side === "home" ? "Home team" : "Away team");
}

function scoreValue(fixture: Record<string, any>, side: "home" | "away"): number {
  const value = side === "home"
    ? fixture?.home_score ?? fixture?.score?.home ?? fixture?.scores?.home ?? fixture?.home_team_score
    : fixture?.away_score ?? fixture?.score?.away ?? fixture?.scores?.away ?? fixture?.away_team_score;
  return Number(value);
}

function appearanceLine(fixture: Record<string, any>, playerName: string): string {
  const status = fixture?.player_status ?? {};
  const appearance = status?.appearance ?? {};
  const minutes = Number(appearance?.minutes);
  const played = status?.played === true || status?.type === "played";

  if (played) {
    if (Number.isFinite(minutes) && minutes > 0) {
      return appearance?.started === true
        ? `${playerName} started and played ${minutes} minutes.`
        : `${playerName} came on as a substitute and played ${minutes} minutes.`;
    }
    return `${playerName} featured.`;
  }

  if (status?.type === "unused_substitute") {
    return `${playerName} was an unused substitute.`;
  }

  const summary = String(appearance?.summary ?? status?.summary ?? "").toLowerCase();
  if (summary.includes("not in the squad")) {
    return `${playerName} was not in the squad.`;
  }

  return `${playerName} did not feature.`;
}

function playerGoalAndAssistTotals(fixture: Record<string, any>, playerId: number): { goals: number; assists: number } {
  const incidents = Array.isArray(fixture?.incidents) ? fixture.incidents : [];
  const goals = incidents.filter((incident: any) =>
    String(incident?.type ?? "").toLowerCase() === "goal" &&
    Number(incident?.player_id) === playerId &&
    incident?.is_own_goal !== true
  ).length;
  const assists = incidents.filter((incident: any) =>
    String(incident?.type ?? "").toLowerCase() === "goal" &&
    Number(incident?.assist_id) === playerId
  ).length;

  return { goals, assists };
}

export function buildHamzaFacebookPost(
  fixture: Record<string, any>,
  playerId: number,
  playerName = "Hamza Choudhury"
): { message: string; link: string } {
  if (!isConfirmedFinalFixture(fixture)) {
    throw new Error("A confirmed final fixture with a valid score is required before publishing.");
  }

  const home = teamName(fixture, "home");
  const away = teamName(fixture, "away");
  const homeScore = scoreValue(fixture, "home");
  const awayScore = scoreValue(fixture, "away");
  const { goals, assists } = playerGoalAndAssistTotals(fixture, playerId);

  const message = [
    "FULL TIME",
    `${home} ${homeScore}–${awayScore} ${away}`,
    appearanceLine(fixture, playerName),
    `Goals: ${goals} | Assists: ${assists}`
  ].join("\n\n");

  return { message, link: HAMZA_SITE_URL };
}
