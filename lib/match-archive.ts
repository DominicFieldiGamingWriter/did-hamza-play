import { unstable_cache } from "next/cache";
import {
  getFinishedTeamFixtures,
  getFinishedTeamFixturesByName,
  getFixtureIncidents,
  getFixturePlayerStats,
  getLeagueById,
  getLineups
} from "./bsd";
import {
  buildMatchRecord,
  currentSeasonStart,
  fixtureIdOf,
  kickoffOf,
  parseStoredMatchRecord,
  uniqueMatches,
  type MatchRecord
} from "./match-record";
import { PLAYER_NAME } from "./site";
import { getSupabaseAdmin } from "./supabase";

const ARCHIVE_TABLE = "player_match_archive";
const BACKFILL_LIMIT = 6;

type PageSnapshot = {
  player_id?: number | null;
  player_name?: string | null;
  team_id?: number | null;
  team_name?: string | null;
  last_fixture?: any;
  player_status?: any;
};

function missingRelation(error: any): boolean {
  const message = String(error?.message ?? error ?? "");
  return /player_match_archive|schema cache|does not exist|Could not find the table/i.test(message);
}

function hasSupabaseConfig(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function readPlayerPage(): Promise<PageSnapshot | null> {
  if (!hasSupabaseConfig()) return null;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("player_page")
      .select("player_id, player_name, team_id, team_name, last_fixture, player_status")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Match archive player page lookup failed:", error);
    return null;
  }
}

async function readArchiveRows(): Promise<MatchRecord[]> {
  if (!hasSupabaseConfig()) return [];
  try {
    const { data, error } = await getSupabaseAdmin()
      .from(ARCHIVE_TABLE)
      .select("record")
      .order("kickoff_at", { ascending: false })
      .limit(80);
    if (error) {
      if (missingRelation(error)) return [];
      throw error;
    }
    return (data ?? [])
      .map((row: any) => parseStoredMatchRecord(row?.record))
      .filter((record: MatchRecord | null): record is MatchRecord => Boolean(record));
  } catch (error) {
    if (!missingRelation(error)) {
      console.error("Match archive read failed:", error);
    }
    return [];
  }
}

async function upsertMatchRecord(record: MatchRecord): Promise<boolean> {
  if (!hasSupabaseConfig()) return false;
  try {
    const { error } = await getSupabaseAdmin()
      .from(ARCHIVE_TABLE)
      .upsert(
        {
          fixture_id: record.fixtureId,
          kickoff_at: record.kickoffAt,
          slug: record.slug,
          record,
          updated_at: new Date().toISOString()
        },
        { onConflict: "fixture_id,kickoff_at" }
      );
    if (error) {
      if (missingRelation(error)) return false;
      throw error;
    }
    return true;
  } catch (error) {
    if (!missingRelation(error)) {
      console.error("Match archive upsert failed:", error);
    }
    return false;
  }
}

async function competitionNameForFixture(fixture: any): Promise<string> {
  const existing =
    fixture?.league?.name ??
    fixture?.competition?.name ??
    fixture?.league_name ??
    fixture?.competition_name ??
    "";
  if (typeof existing === "string" && existing.trim()) return existing.trim();
  const leagueId = Number(fixture?.league_id ?? fixture?.league?.id);
  if (!Number.isSafeInteger(leagueId) || leagueId <= 0) return "";
  const league = await getLeagueById(leagueId);
  return typeof league?.name === "string" ? league.name.trim() : "";
}

async function recordFromLastFixture(page: PageSnapshot | null): Promise<MatchRecord | null> {
  if (!page?.last_fixture) return null;
  const playerId = Number(page.player_id) || 6135;
  const fixture = {
    ...page.last_fixture,
    competition:
      page.last_fixture?.competition ??
      page.last_fixture?.league_name ??
      (await competitionNameForFixture(page.last_fixture))
  };
  return buildMatchRecord({
    fixture,
    playerId,
    playerName: page.player_name ?? PLAYER_NAME,
    incidents: Array.isArray(page.last_fixture?.incidents) ? page.last_fixture.incidents : []
  });
}

const getCachedPublishedMatches = unstable_cache(
  async () => {
    const page = await readPlayerPage();
    const archived = await readArchiveRows();
    const latest = await recordFromLastFixture(page);
    return uniqueMatches(latest ? [latest, ...archived] : archived);
  },
  ["hamza-published-matches"],
  { revalidate: 60, tags: ["hamza-player-page", "hamza-match-archive"] }
);

export async function getPublishedMatches(): Promise<MatchRecord[]> {
  try {
    return await getCachedPublishedMatches();
  } catch (error) {
    console.error("Published match lookup failed:", error);
    const page = await readPlayerPage();
    const latest = await recordFromLastFixture(page);
    return latest ? [latest] : [];
  }
}

export async function getPublishedMatchBySlug(slug: string): Promise<MatchRecord | null> {
  const matches = await getPublishedMatches();
  return matches.find((match) => match.slug === slug) ?? null;
}

async function enrichFinishedFixture(
  fixture: any,
  playerId: number,
  playerName: string,
  teamType: "club" | "national"
): Promise<MatchRecord | null> {
  const fixtureId = fixtureIdOf(fixture);
  if (!fixtureId) return null;
  const [lineups, playerStats, incidents, competition] = await Promise.all([
    getLineups(fixtureId).catch(() => null),
    getFixturePlayerStats(fixtureId).catch(() => null),
    getFixtureIncidents(fixtureId).catch(() => []),
    competitionNameForFixture(fixture)
  ]);
  return buildMatchRecord({
    fixture: {
      ...fixture,
      tracked_team_type: teamType,
      competition
    },
    playerId,
    playerName,
    lineups,
    playerStats,
    incidents: Array.isArray(incidents) ? incidents : []
  });
}

export async function syncMatchArchiveFromRefresh(options: {
  lastFixture: any;
  playerId: number;
  playerName: string;
  teamId: number;
  teamName: string;
  nationalTeam?: { id?: number | null; name?: string | null } | null;
}): Promise<{ stored: number; backfilled: number }> {
  let stored = 0;
  let backfilled = 0;
  const playerId = Number(options.playerId) || 6135;
  const playerName = options.playerName || PLAYER_NAME;

  const latest = buildMatchRecord({
    fixture: {
      ...options.lastFixture,
      tracked_team_name: options.lastFixture?.tracked_team_name ?? options.teamName
    },
    playerId,
    playerName,
    incidents: Array.isArray(options.lastFixture?.incidents) ? options.lastFixture.incidents : []
  });
  if (latest && (await upsertMatchRecord(latest))) stored += 1;

  const existing = await readArchiveRows();
  const existingKeys = new Set(existing.map((match) => `${match.fixtureId}:${match.kickoffAt}`));
  if (latest) existingKeys.add(`${latest.fixtureId}:${latest.kickoffAt}`);

  const seasonStart = currentSeasonStart().getTime();
  const candidates: Array<{ fixture: any; teamType: "club" | "national" }> = [];

  try {
    if (options.teamId > 0) {
      const clubFinished = await getFinishedTeamFixtures(options.teamId);
      for (const fixture of clubFinished) {
        candidates.push({ fixture, teamType: "club" });
      }
    }
  } catch (error) {
    console.error("Club match archive listing failed:", error);
  }

  const nationalName = String(options.nationalTeam?.name ?? "Bangladesh").trim();
  try {
    const nationalFinished = options.nationalTeam?.id
      ? await getFinishedTeamFixtures(Number(options.nationalTeam.id))
      : await getFinishedTeamFixturesByName(nationalName);
    for (const fixture of nationalFinished) {
      candidates.push({ fixture, teamType: "national" });
    }
  } catch (error) {
    console.error("National match archive listing failed:", error);
  }

  const pending = candidates.filter(({ fixture }) => {
    const id = fixtureIdOf(fixture);
    const kickoff = kickoffOf(fixture);
    if (!id || !kickoff) return false;
    if (Date.parse(kickoff) < seasonStart) return false;
    return !existingKeys.has(`${id}:${kickoff}`);
  });

  for (const item of pending.slice(0, BACKFILL_LIMIT)) {
    try {
      const record = await enrichFinishedFixture(item.fixture, playerId, playerName, item.teamType);
      if (!record) continue;
      if (await upsertMatchRecord(record)) {
        backfilled += 1;
        existingKeys.add(`${record.fixtureId}:${record.kickoffAt}`);
      }
    } catch (error) {
      console.error("Match archive backfill failed:", error);
    }
  }

  return { stored: stored + backfilled, backfilled };
}
