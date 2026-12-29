import { NextResponse } from "next/server";
import { getEventOdds, getEventOddsRows, getEventPlayerRating, getLeagueById } from "../../../lib/bsd";
import { withBsdUsageContext } from "../../../lib/bsd-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

function authorized(request: Request) {
  const expected = process.env.TROY_DATA_PROXY_TOKEN ?? "";
  const header = request.headers.get("authorization") ?? "";
  return Boolean(expected) && header === `Bearer ${expected}`;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const params = new URL(request.url).searchParams;
  const eventId = Number(params.get("event_id"));
  const playerId = Number(params.get("player_id"));
  const leagueId = Number(params.get("league_id"));
  const includeOddsRows = params.get("include_odds_rows") === "1";

  const hasEvent = Number.isSafeInteger(eventId) && eventId > 0;
  const hasPlayer = Number.isSafeInteger(playerId) && playerId > 0;
  const hasLeague = Number.isSafeInteger(leagueId) && leagueId > 0;
  if (!hasEvent && !hasLeague) {
    return NextResponse.json({ ok: false, error: "A valid event_id or league_id is required." }, { status: 400 });
  }

  try {
    const data = await withBsdUsageContext(
      { job_type: "troy_match_data", site: "troy" },
      async () => {
        const [odds, oddsRows, rating, league] = await Promise.all([
          hasEvent && !includeOddsRows ? getEventOdds(eventId) : Promise.resolve(null),
          hasEvent && includeOddsRows ? getEventOddsRows(eventId) : Promise.resolve(null),
          hasEvent && hasPlayer ? getEventPlayerRating(eventId, playerId) : Promise.resolve(null),
          hasLeague ? getLeagueById(leagueId) : Promise.resolve(null)
        ]);
        return {
          odds: odds ?? null,
          oddsRows: oddsRows ?? null,
          rating: rating ?? null,
          league: league ?? null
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
