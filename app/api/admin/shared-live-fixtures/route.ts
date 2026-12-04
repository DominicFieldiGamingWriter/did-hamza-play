import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../../lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

function isAuthorized(request: Request): boolean {
  const expected = process.env.SHARED_LIVE_FIXTURE_SECRET ?? "";
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected), b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseFixture(value: any) {
  const id = Number(value?.fixture_id ?? value?.id ?? value?.event_id);
  const kickoff = value?.kickoff_at ?? value?.date ?? value?.event_date;
  if (!Number.isSafeInteger(id) || id <= 0 || typeof kickoff !== "string" || !Number.isFinite(Date.parse(kickoff))) return null;
  const timestamp = Date.parse(kickoff), now = Date.now();
  if (timestamp < now - 6 * 60 * 60 * 1000 || timestamp > now + 30 * 24 * 60 * 60 * 1000) return null;
  return { fixture_id: id, kickoff_at: new Date(timestamp).toISOString() };
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) return NextResponse.json({ ok: false }, { status: 401 });
  let payload: any;
  try { payload = await request.json(); } catch { return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 }); }
  if (payload?.site !== "ben" || !Array.isArray(payload?.fixtures) || payload.fixtures.length > 30) {
    return NextResponse.json({ ok: false, error: "Invalid fixture registration." }, { status: 400 });
  }
  const admin = getSupabaseAdmin();
  const fixtures = payload.fixtures.map(parseFixture).filter(Boolean);
  let registered = 0;
  for (const fixture of fixtures) {
    const { data: existing, error: readError } = await admin.from("shared_live_fixtures")
      .select("requested_by").eq("fixture_id", fixture.fixture_id).eq("kickoff_at", fixture.kickoff_at).maybeSingle();
    if (readError) return NextResponse.json({ ok: false, error: "Could not read fixture registry." }, { status: 500 });
    const requestedBy = Array.from(new Set([...(Array.isArray(existing?.requested_by) ? existing.requested_by : []), "ben"]));
    const { error } = await admin.from("shared_live_fixtures").upsert({
      fixture_id: fixture.fixture_id, kickoff_at: fixture.kickoff_at, requested_by: requestedBy
    }, { onConflict: "fixture_id,kickoff_at" });
    if (error) return NextResponse.json({ ok: false, error: "Could not register shared fixture." }, { status: 500 });
    registered++;
  }
  return NextResponse.json({ ok: true, registered }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const url = new URL(request.url);
  const fixtureId = Number(url.searchParams.get("fixture_id"));
  const kickoffRaw = url.searchParams.get("kickoff_at");
  if (!Number.isSafeInteger(fixtureId) || fixtureId <= 0) return NextResponse.json({ ok: false, error: "fixture_id is required." }, { status: 400 });
  let query = getSupabaseAdmin().from("shared_live_fixtures")
    .select("fixture_id,kickoff_at,lifecycle_state,provider_status,snapshot,checked_at,updated_at,last_error")
    .eq("fixture_id", fixtureId);
  if (kickoffRaw) {
    const kickoff = new Date(kickoffRaw);
    if (!Number.isFinite(kickoff.getTime())) return NextResponse.json({ ok: false, error: "Invalid kickoff_at." }, { status: 400 });
    query = query.eq("kickoff_at", kickoff.toISOString());
  }
  const { data, error } = await query.order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: "Could not read shared fixture." }, { status: 500 });
  return NextResponse.json({ ok: true, record: data ?? null }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
