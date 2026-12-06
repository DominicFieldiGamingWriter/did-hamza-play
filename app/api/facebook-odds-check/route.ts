import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getEventOdds, getEventOddsRows } from "../../../lib/bsd";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request) {
  const expected = process.env.FACEBOOK_ODDS_CHECK_SECRET ?? "";
  const supplied = new URL(request.url).searchParams.get("key") ?? "";
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  if (!a.length || a.length !== b.length || !timingSafeEqual(a,b)) {
    return NextResponse.json({ ok:false }, { status:404 });
  }
  try {
    const [summary, oddsRows] = await Promise.all([
      getEventOdds(214198),
      getEventOddsRows(214198, "1x2")
    ]);
    return NextResponse.json({
      ok: Boolean(summary || oddsRows),
      summary,
      oddsRows
    });
  } catch (error) {
    return NextResponse.json({
      ok:false,
      error: error instanceof Error ? error.message : "Odds lookup failed"
    }, { status:502 });
  }
}
