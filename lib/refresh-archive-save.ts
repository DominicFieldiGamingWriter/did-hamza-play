import { parseStoredMatchRecord, uniqueMatches, type MatchRecord } from "./match-record";

export function mergeRefreshArchiveRecords(snapshotArchive: unknown, latestArchive: unknown): MatchRecord[] {
  const parse = (value: unknown) => (Array.isArray(value) ? value : [])
    .map((row) => parseStoredMatchRecord(row))
    .filter((record): record is MatchRecord => Boolean(record));
  return uniqueMatches([...parse(snapshotArchive), ...parse(latestArchive)]);
}

export async function saveRefreshPageConditionally(options: {
  payload: any;
  readLatest: () => Promise<{ player_status?: any; updated_at?: string | null } | null>;
  writeIfUnchanged: (payload: any, expectedUpdatedAt: string | null) => Promise<boolean>;
}): Promise<any> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const latest = await options.readLatest();
    if (!latest) throw new Error("Player page row is missing.");
    const latestStatus = latest.player_status && typeof latest.player_status === "object" ? latest.player_status : {};
    const mergedPayload = {
      ...options.payload,
      player_status: {
        ...options.payload.player_status,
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
