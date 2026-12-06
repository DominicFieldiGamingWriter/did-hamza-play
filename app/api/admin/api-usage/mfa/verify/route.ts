import { NextResponse } from "next/server";
import { hasUsageDashboardSession, verifyTotpEnrollment } from "../../../../../../lib/usage-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!(await hasUsageDashboardSession())) return NextResponse.json({ ok: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  const code = typeof (body as { code?: unknown })?.code === "string" ? (body as { code: string }).code : "";
  try {
    if (!(await verifyTotpEnrollment(code))) return NextResponse.json({ ok: false, error: "Invalid authenticator code." }, { status: 401 });
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ ok: false, error: "Could not verify authenticator setup." }, { status: 503 });
  }
}
