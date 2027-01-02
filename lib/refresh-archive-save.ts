import { parseStoredMatchRecord, uniqueMatches, type MatchRecord } from "./match-record";

export function mergeRefreshArchiveRecords(snapshotArchive: unknown, latestArchive: unknown): MatchRecord[] {
  const parse = (value: unknown) => (Array.isArray(value) ? value : [])
    .map((row) => parseStoredMatchRecord(row))
    .filter((record): record is MatchRecord => Boolean(record));
  return uniqueMatches([...parse(snapshotArchive), ...parse(latestArchive)]);
}

type PageSnapshot = {
  player_status?: any;
  live_fixture?: any;
  updated_at?: string | null;
};

function fieldValue(value: unknown): unknown {
  return value ?? null;
}

function canonical(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>).sort().map((key) => [key, canonical((value as Record<string, unknown>)[key])])
    );
  }
  return value;
}

function sameField(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonical(fieldValue(left))) === JSON.stringify(canonical(fieldValue(right)));
}

export function mergeOwnedField(original: unknown, intended: unknown, latest: unknown): unknown {
  return sameField(latest, original) ? fieldValue(intended) : fieldValue(latest);
}

export async function saveRefreshPageConditionally(options: {
  payload: any;
  original?: PageSnapshot | null;
  readLatest: () => Promise<PageSnapshot | null>;
  writeIfUnchanged: (payload: any, expectedUpdatedAt: string | null) => Promise<boolean>;
}): Promise<any> {
  const original = options.original ?? {};
  const originalStatus = original.player_status && typeof original.player_status === "object" ? original.player_status : {};
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await options.readLatest();
    if (!latest) throw new Error("Player page row is missing.");
    const latestStatus = latest.player_status && typeof latest.player_status === "object" ? latest.player_status : {};
    const intendedStatus = options.payload?.player_status && typeof options.payload.player_status === "object"
      ? options.payload.player_status
      : {};
    const mergedPayload = {
      ...options.payload,
      live_fixture: mergeOwnedField(original.live_fixture, options.payload?.live_fixture, latest.live_fixture),
      player_status: {
        ...intendedStatus,
        live_match: mergeOwnedField(originalStatus.live_match, intendedStatus.live_match, latestStatus.live_match),
        fixture_lifecycle: mergeOwnedField(originalStatus.fixture_lifecycle, intendedStatus.fixture_lifecycle, latestStatus.fixture_lifecycle),
        post_match_refresh: mergeOwnedField(originalStatus.post_match_refresh, intendedStatus.post_match_refresh, latestStatus.post_match_refresh),
        match_archive: mergeRefreshArchiveRecords(
          intendedStatus.match_archive,
          latestStatus.match_archive
        )
      },
      updated_at: new Date().toISOString()
    };
    const saved = await options.writeIfUnchanged(mergedPayload, latest.updated_at ?? null);
    if (saved) return mergedPayload;
  }
  throw new Error("Refresh write conflicted with a concurrent player_page update.");
}

export async function writeArchiveConditionally(options: {
  records: MatchRecord[];
  readLatest: () => Promise<PageSnapshot | null>;
  writeIfUnchanged: (playerStatus: any, updatedAt: string, expectedUpdatedAt: string | null) => Promise<boolean>;
}): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await options.readLatest();
    if (!latest) return false;
    const playerStatus = latest.player_status && typeof latest.player_status === "object" ? latest.player_status : {};
    const nextStatus = {
      ...playerStatus,
      match_archive: mergeRefreshArchiveRecords(playerStatus.match_archive, options.records)
    };
    const saved = await options.writeIfUnchanged(nextStatus, new Date().toISOString(), latest.updated_at ?? null);
    if (saved) return true;
  }
  return false;
}
