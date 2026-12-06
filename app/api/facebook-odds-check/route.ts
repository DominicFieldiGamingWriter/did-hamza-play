import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getEventOdds } from "../../../lib/bsd";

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
    const payload = await getEventOdds(214198);
    return NextResponse.json({
      ok: Boolean(payload),
      payload
    });
  } catch (error) {
    return NextResponse.json({
      ok:false,
      error: error instanceof Error ? error.message : "Odds lookup failed"
    }, { status:502 });
  }
}
