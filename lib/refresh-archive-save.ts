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

export async function saveRefreshPageConditionally(options: {
  payload: any;
  startedUpdatedAt?: string | null;
  readLatest: () => Promise<PageSnapshot | null>;
  writeIfUnchanged: (payload: any, expectedUpdatedAt: string | null) => Promise<boolean>;
}): Promise<any> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await options.readLatest();
    if (!latest) throw new Error("Player page row is missing.");
    const latestStatus = latest.player_status && typeof latest.player_status === "object" ? latest.player_status : {};
    const pageChanged = Boolean(options.startedUpdatedAt) && latest.updated_at !== options.startedUpdatedAt;
    const mergedPayload = {
      ...options.payload,
      live_fixture: pageChanged || attempt > 0 ? (latest.live_fixture ?? options.payload.live_fixture ?? null) : options.payload.live_fixture,
      player_status: {
        ...options.payload.player_status,
        live_match: pageChanged || attempt > 0
          ? (latestStatus.live_match ?? options.payload.player_status?.live_match ?? null)
          : options.payload.player_status?.live_match,
        match_archive: mergeRefreshArchiveRecords(
          options.payload?.player_status?.match_archive,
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
