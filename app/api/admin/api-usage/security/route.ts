import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../../../lib/supabase";
import { hasUsageDashboardSession, revokeOtherUsageSessions } from "../../../../../lib/usage-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await hasUsageDashboardSession())) return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const admin = getSupabaseAdmin();
  const [sessions, audit] = await Promise.all([
    admin.rpc("admin_auth_list_sessions"),
    admin.rpc("admin_auth_list_audit", { p_limit: 30 })
  ]);
  if (sessions.error || audit.error) return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ ok: true, sessions: sessions.data ?? [], audit: audit.data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  if (!(await hasUsageDashboardSession())) return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const revoked = await revokeOtherUsageSessions();
    return NextResponse.json({ ok: true, revoked }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
