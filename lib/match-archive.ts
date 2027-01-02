import { unstable_cache } from "next/cache";
import { BsdApiCircuitOpenError } from "./bsd-circuit-breaker";
import {
  getFinishedTeamFixtures,
  getFinishedTeamFixturesByName,
  getFixtureIncidents,
  getFixturePlayerStats,
  getLeagueById,
  getLineups
} from "./bsd";
import {
  getVerifiedBangladeshFinishedFixtures,
  isVerifiedNationalFallbackFixture,
  mergeNationalFixtures
} from "./bangladesh-national-fixtures";
import {
  applyCompetitionToMatchRecord,
  archiveRecordNeedsAppearanceRefresh,
  archiveRecordNeedsRefresh,
  buildMatchRecord,
  competitionLabel,
  currentSeasonStart,
  fixtureIdOf,
  kickoffOf,
  matchRecordKey,
  parseStoredMatchRecord,
  isClubFriendlyMatch,
  mergeLatestFixtureRecord,
  preferNewerMatchRecord,
  preferStoredMatchCompetition,
  replaceMatchRecord,
  uniqueMatches,
  type MatchRecord
} from "./match-record";
import { mergeRefreshArchiveRecords, writeArchiveConditionally } from "./refresh-archive-save";
import { PLAYER_NAME } from "./site";
import { getSupabaseAdmin } from "./supabase";

const ARCHIVE_TABLE = "player_match_archive";
const REQUEST_GAP_MS = 250;
const DEFAULT_BACKFILL_BUDGET_MS = 50_000;

type PageSnapshot = {
  player_id?: number | null;
  player_name?: string | null;
  team_id?: number | null;
  team_name?: string | null;
  last_fixture?: any;
  player_status?: any;
  updated_at?: string | null;
  last_full_refresh_at?: string | null;
  last_fixture_discovery_at?: string | null;
};

export type SeasonBackfillResult = {
  storage: "table" | "player_status";
  listedClub: number;
  listedNational: number;
  seasonCandidates: number;
  alreadyStored: number;
  storedThisRun: number;
  skippedNoData: number;
  remaining: number;
  matches: Array<{ slug: string; kickoffAt: string; homeName: string; awayName: string; played: boolean; appearanceSummary: string }>;
  skipped: Array<{ fixtureId: number; kickoffAt: string | null; reason: string }>;
  rateLimited: boolean;
  retryAt: string | null;
};

function missingRelation(error: any): boolean {
  const message = String(error?.message ?? error ?? "");
  return /player_match_archive|schema cache|does not exist|Could not find the table/i.test(message);
}

function hasSupabaseConfig(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function archiveFromPlayerStatus(playerStatus: any): MatchRecord[] {
  const rows = Array.isArray(playerStatus?.match_archive) ? playerStatus.match_archive : [];
  return rows
    .map((row: any) => parseStoredMatchRecord(row))
    .filter((record: MatchRecord | null): record is MatchRecord => Boolean(record));
}

async function readPlayerPage(): Promise<PageSnapshot | null> {
  if (!hasSupabaseConfig()) return null;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("player_page")
      .select("player_id, player_name, team_id, team_name, last_fixture, player_status, updated_at, last_full_refresh_at, last_fixture_discovery_at")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    return data;
  } catch (error) {
    console.error("Match archive player page lookup failed:", error);
    return null;
  }
}

async function tableAvailable(): Promise<boolean> {
  if (!hasSupabaseConfig()) return false;
  const { error } = await getSupabaseAdmin()
    .from(ARCHIVE_TABLE)
    .select("fixture_id")
    .limit(1);
  if (!error) return true;
  if (missingRelation(error)) return false;
  console.error("Match archive table probe failed:", error);
  return false;
}

async function readTableRows(): Promise<MatchRecord[]> {
  if (!hasSupabaseConfig()) return [];
  try {
    const { data, error } = await getSupabaseAdmin()
      .from(ARCHIVE_TABLE)
      .select("record")
      .order("kickoff_at", { ascending: false })
      .limit(120);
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

async function writePlayerStatusArchive(records: MatchRecord[]): Promise<boolean> {
  try {
    const saved = await writeArchiveConditionally({
      records,
      readLatest: async () => readPlayerPage(),
      writeIfUnchanged: async (playerStatus, updatedAt, expectedUpdatedAt) => {
        let update = getSupabaseAdmin()
          .from("player_page")
          .update({ player_status: playerStatus, updated_at: updatedAt })
          .eq("id", 1);
        if (expectedUpdatedAt) update = update.eq("updated_at", expectedUpdatedAt);
        const { data, error } = await update.select("id").maybeSingle();
        if (error) {
          console.error("Match archive player_status write failed:", error);
          return false;
        }
        return Boolean(data);
      }
    });
    if (!saved) console.error("Match archive player_status write conflicted with a concurrent player_page update.");
    return saved;
  } catch (error) {
    console.error("Match archive player_status write failed:", error);
    return false;
  }
}

async function upsertMatchRecord(record: MatchRecord, existing: MatchRecord[]): Promise<boolean> {
  if (!hasSupabaseConfig()) return false;
  const latestExisting = await readStoredMatches();
  const pool = uniqueMatches([...existing, ...latestExisting]);
  const stored = pool.find((match) => match.fixtureId === record.fixtureId);
  const chosen = stored ? preferNewerMatchRecord(stored, record) : record;
  if (stored && chosen === stored) return true;
  const stamped = { ...chosen, archivedAt: new Date().toISOString() };
  const merged = replaceMatchRecord(pool, stamped);
  record = stamped;

  if (await tableAvailable()) {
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
    if (!error) {
      await writePlayerStatusArchive(merged);
      return true;
    }
    if (!missingRelation(error)) {
      console.error("Match archive upsert failed:", error);
      return false;
    }
  }

  return writePlayerStatusArchive(merged);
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

async function fixtureWithResolvedCompetition(fixture: any, extra: Record<string, unknown> = {}): Promise<any> {
  const tagged = { ...fixture, ...extra };
  const competition = competitionLabel(tagged) || (await competitionNameForFixture(tagged));
  return {
    ...tagged,
    competition
  };
}

async function recordFromLastFixture(page: PageSnapshot | null): Promise<MatchRecord | null> {
  if (!page?.last_fixture) return null;
  const playerId = Number(page.player_id) || 6135;
  const fixture = await fixtureWithResolvedCompetition(page.last_fixture);
  return buildMatchRecord({
    fixture,
    playerId,
    playerName: page.player_name ?? PLAYER_NAME,
    incidents: Array.isArray(page.last_fixture?.incidents) ? page.last_fixture.incidents : []
  });
}

async function readStoredMatches(): Promise<MatchRecord[]> {
  const page = await readPlayerPage();
  const tableRows = await readTableRows();
  const statusRows = archiveFromPlayerStatus(page?.player_status);
  return uniqueMatches([...tableRows, ...statusRows]).filter((match) => !isClubFriendlyMatch(match));
}

async function readStoredMatchesIncludingFriendlies(): Promise<MatchRecord[]> {
  const page = await readPlayerPage();
  const tableRows = await readTableRows();
  const statusRows = archiveFromPlayerStatus(page?.player_status);
  return uniqueMatches([...tableRows, ...statusRows]);
}

async function purgeClubFriendlyRecords(): Promise<void> {
  const stored = await readStoredMatchesIncludingFriendlies();
  const kept = stored.filter((match) => !isClubFriendlyMatch(match));
  if (kept.length === stored.length) return;
  await writePlayerStatusArchive(kept);
  if (await tableAvailable()) {
    const friendlies = stored.filter((match) => isClubFriendlyMatch(match));
    for (const match of friendlies) {
      await getSupabaseAdmin()
        .from(ARCHIVE_TABLE)
        .delete()
        .eq("fixture_id", match.fixtureId)
        .eq("kickoff_at", match.kickoffAt);
    }
  }
}

const getCachedPublishedMatches = unstable_cache(
  async () => {
    const page = await readPlayerPage();
    const archived = await readStoredMatches();
    const latest = await recordFromLastFixture(page);
    const published = uniqueMatches(
      latest && !isClubFriendlyMatch(latest)
        ? [latest, ...archived.map((match) => preferStoredMatchCompetition(match, latest))]
        : archived
    );
    return published.filter((match) => !isClubFriendlyMatch(match));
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
    return latest && !isClubFriendlyMatch(latest) ? [latest] : [];
  }
}

export async function getPublishedMatchBySlug(slug: string): Promise<MatchRecord | null> {
  const matches = await getPublishedMatches();
  return matches.find((match) => match.slug === slug) ?? null;
}

export async function getPlayerPageFreshness(): Promise<{
  updatedAt: string | null;
  lastFullRefreshAt: string | null;
  lastFixtureDiscoveryAt: string | null;
}> {
  const page = await readPlayerPage();
  return {
    updatedAt: page?.updated_at ?? null,
    lastFullRefreshAt: page?.last_full_refresh_at ?? null,
    lastFixtureDiscoveryAt: page?.last_fixture_discovery_at ?? null
  };
}

export async function isHiddenClubFriendlySlug(slug: string): Promise<boolean> {
  const stored = await readStoredMatchesIncludingFriendlies();
  return stored.some((match) => match.slug === slug && isClubFriendlyMatch(match));
}

async function enrichFinishedFixture(
  fixture: any,
  playerId: number,
  playerName: string,
  teamType: "club" | "national"
): Promise<MatchRecord | null> {
  const fixtureId = fixtureIdOf(fixture);
  if (!fixtureId) return null;

  if (isVerifiedNationalFallbackFixture(fixture)) {
    const competition = competitionLabel(fixture) || (await competitionNameForFixture(fixture));
    return buildMatchRecord({
      fixture: {
        ...fixture,
        tracked_team_type: teamType,
        competition
      },
      playerId,
      playerName,
      incidents: Array.isArray(fixture?.incidents) ? fixture.incidents : []
    });
  }

  const lineups = await getLineups(fixtureId).catch((error) => {
    if (error instanceof BsdApiCircuitOpenError) throw error;
    return null;
  });
  await sleep(REQUEST_GAP_MS);
  const playerStats = await getFixturePlayerStats(fixtureId).catch((error) => {
    if (error instanceof BsdApiCircuitOpenError) throw error;
    return null;
  });
  await sleep(REQUEST_GAP_MS);
  const incidents = await getFixtureIncidents(fixtureId).catch((error) => {
    if (error instanceof BsdApiCircuitOpenError) throw error;
    return [];
  });
  const competition = await competitionNameForFixture(fixture);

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

async function listSeasonCandidates(options: {
  teamId: number;
  nationalTeam?: { id?: number | null; name?: string | null } | null;
}): Promise<{
  club: any[];
  national: any[];
  candidates: Array<{ fixture: any; teamType: "club" | "national" }>;
}> {
  const seasonStart = currentSeasonStart().getTime();
  let club: any[] = [];
  let national: any[] = [];

  if (options.teamId > 0) {
    try {
      club = await getFinishedTeamFixtures(options.teamId);
    } catch (error) {
      if (error instanceof BsdApiCircuitOpenError) throw error;
      const message = error instanceof Error ? error.message : "Club fixture listing failed.";
      throw new Error(`Club fixture source listing failed: ${message}`);
    }
  }

  const nationalName = String(options.nationalTeam?.name ?? "Bangladesh").trim();
  try {
    const byId = options.nationalTeam?.id
      ? await getFinishedTeamFixtures(Number(options.nationalTeam.id))
      : [];
    const byName = nationalName
      ? await getFinishedTeamFixturesByName(nationalName || "Bangladesh")
      : [];
    national = mergeNationalFixtures(byId, byName);
  } catch (error) {
    if (error instanceof BsdApiCircuitOpenError) throw error;
    const message = error instanceof Error ? error.message : "National fixture listing failed.";
    throw new Error(`National fixture source listing failed: ${message}`);
  }
  national = mergeNationalFixtures(
    national,
    getVerifiedBangladeshFinishedFixtures(seasonStart)
  );

  const seen = new Set<string>();
  const candidates: Array<{ fixture: any; teamType: "club" | "national" }> = [];
  for (const [teamType, fixtures] of [["club", club], ["national", national]] as const) {
    for (const fixture of fixtures) {
      const id = fixtureIdOf(fixture);
      const kickoff = kickoffOf(fixture);
      if (!id || !kickoff) continue;
      if (Date.parse(kickoff) < seasonStart) continue;
      const classified = await fixtureWithResolvedCompetition(fixture, { tracked_team_type: teamType });
      if (teamType === "club" && isClubFriendlyMatch(classified)) continue;
      const key = `${id}:${kickoff}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({ fixture: classified, teamType });
    }
  }

  candidates.sort((a, b) => Date.parse(kickoffOf(b.fixture) ?? "") - Date.parse(kickoffOf(a.fixture) ?? ""));
  return { club, national, candidates };
}

export async function mergeRefreshArchive(snapshotArchive: unknown): Promise<MatchRecord[]> {
  const latest = await readStoredMatchesIncludingFriendlies();
  return mergeRefreshArchiveRecords(snapshotArchive, latest);
}

export async function getMatchArchiveStatus() {
  const page = await readPlayerPage();
  const stored = await readStoredMatches();
  const latest = await recordFromLastFixture(page);
  const published = uniqueMatches(
    latest ? [latest, ...stored.map((match) => preferStoredMatchCompetition(match, latest))] : stored
  );
  return {
    storage: (await tableAvailable()) ? "table" as const : "player_status" as const,
    stored: stored.length,
    published: published.length,
    slugs: published.map((match) => match.slug)
  };
}

export async function backfillSeasonMatchArchive(options: {
  budgetMs?: number;
} = {}): Promise<SeasonBackfillResult> {
  const startedAt = Date.now();
  const budgetMs = options.budgetMs ?? DEFAULT_BACKFILL_BUDGET_MS;
  const page = await readPlayerPage();
  if (!page) {
    throw new Error("Player page snapshot is unavailable.");
  }
  await purgeClubFriendlyRecords();

  const playerId = Number(page.player_id) || 6135;
  const playerName = String(page.player_name ?? PLAYER_NAME);
  const teamId = Number(page.team_id) || 0;
  const nationalTeam = page.player_status?.national_team_reference ?? { name: "Bangladesh" };
  const storage = (await tableAvailable()) ? "table" as const : "player_status" as const;

  let stored = await readStoredMatches();
  const latest = await recordFromLastFixture(page);
  if (latest) {
    const mergedLatest = mergeLatestFixtureRecord(
      stored.find((match) => matchRecordKey(match) === matchRecordKey(latest)),
      latest
    );
    await upsertMatchRecord(mergedLatest, stored);
    stored = replaceMatchRecord(stored, mergedLatest);
  }

  const listed = await listSeasonCandidates({ teamId, nationalTeam });
  const storedByKey = new Map(stored.map((match) => [matchRecordKey(match), match]));
  const pending = listed.candidates.filter(({ fixture }) => {
    const id = fixtureIdOf(fixture);
    const kickoff = kickoffOf(fixture);
    if (!id || !kickoff) return false;
    return archiveRecordNeedsRefresh(storedByKey.get(`${id}:${kickoff}`));
  });

  let storedThisRun = 0;
  let skippedNoData = 0;
  const skipped: SeasonBackfillResult["skipped"] = [];
  const excludedFriendlyKeys = new Set<string>();
  let rateLimited = false;
  let retryAt: string | null = null;

  for (const item of pending) {
    if (Date.now() - startedAt > budgetMs) break;
    const fixtureId = fixtureIdOf(item.fixture);
    const kickoffAt = kickoffOf(item.fixture);
    try {
      if (item.teamType === "club" && isClubFriendlyMatch(item.fixture)) {
        if (fixtureId && kickoffAt) excludedFriendlyKeys.add(`${fixtureId}:${kickoffAt}`);
        skipped.push({ fixtureId, kickoffAt, reason: "club_friendly" });
        continue;
      }
      const existing = fixtureId && kickoffAt ? storedByKey.get(`${fixtureId}:${kickoffAt}`) : undefined;
      if (existing && !archiveRecordNeedsAppearanceRefresh(existing) && !competitionLabel(existing)) {
        const competition = competitionLabel(item.fixture) || (await competitionNameForFixture(item.fixture));
        if (!competition) {
          skipped.push({ fixtureId, kickoffAt, reason: "missing_competition" });
          continue;
        }
        const patched = applyCompetitionToMatchRecord(existing, competition);
        if (item.teamType === "club" && isClubFriendlyMatch(patched)) {
          if (fixtureId && kickoffAt) excludedFriendlyKeys.add(`${fixtureId}:${kickoffAt}`);
          skipped.push({ fixtureId, kickoffAt, reason: "club_friendly" });
          continue;
        }
        const saved = await upsertMatchRecord(patched, stored);
        if (!saved) {
          skipped.push({ fixtureId, kickoffAt, reason: "store_failed" });
          continue;
        }
        stored = replaceMatchRecord(stored, patched);
        storedByKey.set(matchRecordKey(patched), patched);
        storedThisRun += 1;
        continue;
      }
      const record = await enrichFinishedFixture(item.fixture, playerId, playerName, item.teamType);
      if (!record) {
        const competition = await competitionNameForFixture(item.fixture);
        if (item.teamType === "club" && isClubFriendlyMatch({ ...item.fixture, competition })) {
          if (fixtureId && kickoffAt) excludedFriendlyKeys.add(`${fixtureId}:${kickoffAt}`);
          skipped.push({ fixtureId, kickoffAt, reason: "club_friendly" });
          continue;
        }
        skippedNoData += 1;
        skipped.push({ fixtureId, kickoffAt, reason: "no_appearance_data" });
        continue;
      }
      const saved = await upsertMatchRecord(record, stored);
      if (!saved) {
        skipped.push({ fixtureId, kickoffAt, reason: "store_failed" });
        continue;
      }
      stored = replaceMatchRecord(stored, record);
      storedByKey.set(matchRecordKey(record), record);
      storedThisRun += 1;
      await sleep(REQUEST_GAP_MS);
    } catch (error) {
      if (error instanceof BsdApiCircuitOpenError) {
        rateLimited = true;
        retryAt = error.retryAt;
        break;
      }
      skipped.push({
        fixtureId,
        kickoffAt,
        reason: error instanceof Error ? error.message.slice(0, 180) : "backfill_failed"
      });
    }
  }

  const remaining = listed.candidates.filter(({ fixture, teamType }) => {
    const id = fixtureIdOf(fixture);
    const kickoff = kickoffOf(fixture);
    if (!id || !kickoff) return false;
    if (teamType === "club" && isClubFriendlyMatch(fixture)) return false;
    if (excludedFriendlyKeys.has(`${id}:${kickoff}`)) return false;
    return archiveRecordNeedsRefresh(storedByKey.get(`${id}:${kickoff}`));
  }).length;

  return {
    storage,
    listedClub: listed.club.filter((fixture) => {
      const kickoff = kickoffOf(fixture);
      return Boolean(kickoff && Date.parse(kickoff) >= currentSeasonStart().getTime());
    }).length,
    listedNational: listed.national.filter((fixture) => {
      const kickoff = kickoffOf(fixture);
      return Boolean(kickoff && Date.parse(kickoff) >= currentSeasonStart().getTime());
    }).length,
    seasonCandidates: listed.candidates.length,
    alreadyStored: listed.candidates.length - pending.length,
    storedThisRun,
    skippedNoData,
    remaining,
    matches: stored.map((match) => ({
      slug: match.slug,
      kickoffAt: match.kickoffAt,
      homeName: match.homeName,
      awayName: match.awayName,
      played: match.played,
      appearanceSummary: match.appearanceSummary
    })),
    skipped,
    rateLimited,
    retryAt
  };
}

export async function syncMatchArchiveFromRefresh(options: {
  lastFixture: any;
  playerId: number;
  playerName: string;
  teamId: number;
  teamName: string;
  nationalTeam?: { id?: number | null; name?: string | null } | null;
}): Promise<{ stored: number; backfilled: number }> {
  const latest = buildMatchRecord({
    fixture: await fixtureWithResolvedCompetition(options.lastFixture, {
      tracked_team_name: options.lastFixture?.tracked_team_name ?? options.teamName
    }),
    playerId: Number(options.playerId) || 6135,
    playerName: options.playerName || PLAYER_NAME,
    incidents: Array.isArray(options.lastFixture?.incidents) ? options.lastFixture.incidents : []
  });
  const existing = await readStoredMatches();
  if (latest) {
    const mergedLatest = mergeLatestFixtureRecord(
      existing.find((match) => matchRecordKey(match) === matchRecordKey(latest)),
      latest
    );
    await upsertMatchRecord(mergedLatest, existing);
  }

  try {
    const result = await backfillSeasonMatchArchive({ budgetMs: 20_000 });
    return { stored: result.matches.length, backfilled: result.storedThisRun };
  } catch (error) {
    console.error("Season match archive refresh backfill failed:", error);
    return { stored: existing.length + (latest ? 1 : 0), backfilled: 0 };
  }
}
