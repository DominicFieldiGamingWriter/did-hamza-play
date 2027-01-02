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
  last_fixture?: any;
  next_fixtures?: any;
  last_full_refresh_at?: string | null;
  last_fixture_discovery_at?: string | null;
  updated_at?: string | null;
};

const MERGED_PAGE_FIELDS = [
  "live_fixture",
  "last_fixture",
  "next_fixtures",
  "last_full_refresh_at",
  "last_fixture_discovery_at"
] as const;

function mergeStatusFields(originalStatus: Record<string, any>, intendedStatus: Record<string, any>, latestStatus: Record<string, any>) {
  const merged = { ...intendedStatus };
  const keys = new Set([
    ...Object.keys(originalStatus),
    ...Object.keys(intendedStatus),
    ...Object.keys(latestStatus)
  ]);
  for (const key of keys) {
    if (key === "match_archive") continue;
    const intended = Object.prototype.hasOwnProperty.call(intendedStatus, key) ? intendedStatus[key] : originalStatus[key];
    merged[key] = mergeOwnedField(originalStatus[key], intended, latestStatus[key]);
  }
  merged.match_archive = mergeRefreshArchiveRecords(intendedStatus.match_archive, latestStatus.match_archive);
  return merged;
}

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
      player_status: mergeStatusFields(originalStatus, intendedStatus, latestStatus),
      updated_at: new Date().toISOString()
    };
    for (const field of MERGED_PAGE_FIELDS) {
      const intended = Object.prototype.hasOwnProperty.call(options.payload ?? {}, field)
        ? options.payload[field]
        : (original as Record<string, any>)[field];
      mergedPayload[field] = mergeOwnedField(
        (original as Record<string, any>)[field],
        intended,
        (latest as Record<string, any>)[field]
      );
    }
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
