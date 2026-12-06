import { NextResponse } from "next/server";
import { hasUsageDashboardSession, isTotpEnabled } from "../../../../../../lib/usage-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await hasUsageDashboardSession())) return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    return NextResponse.json({ ok: true, enabled: await isTotpEnabled() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
