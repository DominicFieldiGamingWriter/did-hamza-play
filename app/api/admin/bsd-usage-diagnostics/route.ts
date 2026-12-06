import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../../lib/supabase";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
function validSecret(supplied: string, expected: string) {
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function GET(request: Request) {
  const expected = process.env.BSD_USAGE_DIAGNOSTICS_SECRET ?? "";
  const auth = request.headers.get("authorization") ?? "";
  const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!expected || !validSecret(supplied, expected)) return NextResponse.json({ ok: false }, {
    status: 401, headers: { "Cache-Control": "no-store, max-age=0" }
  });
  const site = new URL(request.url).searchParams.get("site");
  if (site !== "hamza" && site !== "ben") return NextResponse.json({ ok: false, error: "Invalid site." }, {
    status: 400, headers: { "Cache-Control": "no-store, max-age=0" }
  });
  const admin = getSupabaseAdmin();
  const [events, runs] = await Promise.all([
    admin.from("bsd_api_usage_events").select("requested_at,endpoint,http_status,latency_ms,outcome,provider_code,job_type,fixture_id")
      .eq("site", site).order("requested_at", { ascending: false }).limit(8),
    admin.from("bsd_api_refresh_runs").select("started_at,finished_at,result,duration_ms,provider_code,job_type,fixture_id")
      .eq("site", site).order("started_at", { ascending: false }).limit(6)
  ]);
  if (events.error || runs.error) return NextResponse.json({ ok: false, error: "Could not load telemetry." }, {
    status: 503, headers: { "Cache-Control": "no-store, max-age=0" }
  });
  return NextResponse.json({ ok: true, telemetry: { recent_api_requests: events.data ?? [], recent_refresh_runs: runs.data ?? [] } },
    { headers: { "Cache-Control": "no-store, max-age=0" } });
}
