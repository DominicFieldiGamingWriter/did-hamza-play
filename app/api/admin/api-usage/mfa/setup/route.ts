import { NextResponse } from "next/server";
import { beginTotpEnrollment, hasUsageDashboardSession, isTotpEnabled } from "../../../../../../lib/usage-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  if (!(await hasUsageDashboardSession())) return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (await isTotpEnabled()) return NextResponse.json({ ok: false, error: "Authenticator is already enabled." }, { status: 409 });
  try {
    const enrollment = await beginTotpEnrollment();
    return NextResponse.json({ ok: true, ...enrollment }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not start authenticator setup." }, { status: 503 });
  }
}
