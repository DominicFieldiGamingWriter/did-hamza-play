import { NextResponse } from "next/server";
import {
  findTeam,
  getEventOdds,
  getEventOddsRows,
  getEventPlayerRating,
  getFinishedTeamFixtures,
  getFinishedTeamFixturesByName,
  getFixtureIncidents,
  getFixturePlayerStats,
  getLeagueById,
  getLineups,
  getPlayer
} from "../../../lib/bsd";
import { withBsdUsageContext } from "../../../lib/bsd-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

function authorized(request: Request) {
  const expected = process.env.TROY_DATA_PROXY_TOKEN ?? "";
  const header = request.headers.get("authorization") ?? "";
  return Boolean(expected) && header === `Bearer ${expected}`;
}

function positiveId(value: string | null): number {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

function fixtureKickoffMs(fixture: any): number {
  const value =
    fixture?.time?.kickoff_at ??
    fixture?.time?.start_time ??
    fixture?.kickoff_at ??
    fixture?.kickoff ??
    fixture?.event_date ??
    fixture?.date ??
    fixture?.start_time ??
    null;
  const timestamp = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function filterSeasonFixtures(fixtures: any[], seasonStart: string | null): any[] {
  if (!seasonStart) return fixtures;
  const startMs = Date.parse(seasonStart.length === 10 ? `${seasonStart}T00:00:00.000Z` : seasonStart);
  if (!Number.isFinite(startMs)) return fixtures;
  return fixtures.filter((fixture) => fixtureKickoffMs(fixture) >= startMs);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const eventId = positiveId(params.get("event_id"));
  const playerId = positiveId(params.get("player_id"));
  const leagueId = positiveId(params.get("league_id"));
  const teamId = positiveId(params.get("team_id"));
  const teamName = (params.get("team_name") ?? "").trim();
  const seasonStart = (params.get("season_start") ?? "").trim() || null;
  const includeOddsRows = params.get("include_odds_rows") === "1";
  const includeLineups = params.get("include_lineups") === "1";
  const includePlayerStats = params.get("include_player_stats") === "1";
  const includeIncidents = params.get("include_incidents") === "1";
  const includePlayer = params.get("include_player") === "1";
  const lookupTeam = params.get("lookup_team") === "1";
  const finished = params.get("finished") === "1";

  const hasEvent = eventId > 0;
  const hasPlayer = playerId > 0;
  const hasLeague = leagueId > 0;
  const wantsSeasonFixtures = finished && (teamId > 0 || Boolean(teamName));
  const wantsTeamLookup = lookupTeam && Boolean(teamName);
  const wantsPlayerProfile = includePlayer && hasPlayer;
  const wantsEventArchive = hasEvent && (includeLineups || includePlayerStats || includeIncidents);

  if (!hasEvent && !hasLeague && !wantsSeasonFixtures && !wantsTeamLookup && !wantsPlayerProfile) {
    return NextResponse.json({
      ok: false,
      error: "A valid event_id, league_id, team fixture lookup, team search or player profile request is required."
    }, { status: 400 });
  }

  if (seasonStart && !Number.isFinite(Date.parse(seasonStart.length === 10 ? `${seasonStart}T00:00:00.000Z` : seasonStart))) {
    return NextResponse.json({ ok: false, error: "season_start must be an ISO date." }, { status: 400 });
  }

  try {
    const data = await withBsdUsageContext(
      { job_type: "troy_match_data", site: "troy" },
      async () => {
        const fetchOdds = hasEvent && !includeOddsRows && !wantsEventArchive;
        const [
          odds,
          oddsRows,
          rating,
          league,
          fixtures,
          lineups,
          playerStats,
          incidents,
          player,
          teams
        ] = await Promise.all([
          fetchOdds ? getEventOdds(eventId) : Promise.resolve(null),
          hasEvent && includeOddsRows ? getEventOddsRows(eventId) : Promise.resolve(null),
          hasEvent && hasPlayer ? getEventPlayerRating(eventId, playerId) : Promise.resolve(null),
          hasLeague ? getLeagueById(leagueId) : Promise.resolve(null),
          wantsSeasonFixtures
            ? (teamId > 0 ? getFinishedTeamFixtures(teamId) : getFinishedTeamFixturesByName(teamName))
            : Promise.resolve(null),
          hasEvent && includeLineups ? getLineups(eventId) : Promise.resolve(null),
          hasEvent && includePlayerStats ? getFixturePlayerStats(eventId) : Promise.resolve(null),
          hasEvent && includeIncidents ? getFixtureIncidents(eventId) : Promise.resolve(null),
          wantsPlayerProfile ? getPlayer(playerId) : Promise.resolve(null),
          wantsTeamLookup ? findTeam(teamName) : Promise.resolve(null)
        ]);

        return {
          odds: odds ?? null,
          oddsRows: oddsRows ?? null,
          rating: rating ?? null,
          league: league ?? null,
          fixtures: Array.isArray(fixtures) ? filterSeasonFixtures(fixtures, seasonStart) : undefined,
          lineups: lineups ?? undefined,
          playerStats: playerStats ?? undefined,
          incidents: Array.isArray(incidents) ? incidents : undefined,
          player: player ?? undefined,
          teams: Array.isArray(teams) ? teams : undefined
        };
      }
    );
    return NextResponse.json({ ok: true, ...data }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" }
    });
  } catch (error) {
    console.error("Troy match-data proxy failed:", error);
    return NextResponse.json({
      ok: false,
      error: error instanceof Error ? error.message : "Could not retrieve match data."
    }, { status: 502, headers: { "Cache-Control": "private, no-store, max-age=0" } });
  }
}
