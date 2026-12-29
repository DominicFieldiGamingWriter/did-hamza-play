export const WAITING_FOR_OFFICIAL_LINEUP = "Waiting for the official line-up.";

export function visitorLineupReason(reason?: string | null): string {
  const value = String(reason ?? "").trim();
  if (!value) return WAITING_FOR_OFFICIAL_LINEUP;
  if (
    /BSD marked|completeness or freshness|incomplete or stale|failed completeness/i.test(value)
  ) {
    return WAITING_FOR_OFFICIAL_LINEUP;
  }
  return value;
}
