import { NextResponse } from "next/server";
import {
  createUsageSessionToken,
  getClientIpHash,
  recordAdminAuthEvent,
  revokeUsageSession,
  USAGE_SESSION_COOKIE,
  USAGE_SESSION_SECONDS,
  verifyUsagePassword,
  isTotpEnabled,
  verifyAdminTotp
} from "../../../../../lib/usage-auth";
import { getSupabaseAdmin } from "../../../../../lib/supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "strict" as const,
  path: "/",
  maxAge: USAGE_SESSION_SECONDS
};

export async function POST(request: Request) {
  let body: unknown;
  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > 2048) return NextResponse.json({ ok: false }, { status: 413 });
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    const ipHash = getClientIpHash(request);
    const { data: attempts, error: limitError } = await getSupabaseAdmin().rpc("record_admin_auth_event", {
      p_ip_hash: ipHash,
      p_event: "login_attempt",
      p_user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null
    });
    if (limitError) throw new Error("Rate limiter unavailable.");
    if (Number(attempts) > 5) {
      return NextResponse.json({ ok: false, error: "Too many attempts. Try again in 15 minutes." }, {
        status: 429, headers: { "Retry-After": "900", "Cache-Control": "no-store" }
      });
    }

    const password = typeof (body as { password?: unknown })?.password === "string"
      ? (body as { password: string }).password : "";
    if (!verifyUsagePassword(password)) {
      await recordAdminAuthEvent(request, "login_failed");
      return NextResponse.json({ ok: false, error: "Incorrect password." }, {
        status: 401, headers: { "Cache-Control": "no-store" }
      });
    }

    if (await isTotpEnabled()) {
      const code = typeof (body as { code?: unknown })?.code === "string" ? (body as { code: string }).code : "";
      if (!(await verifyAdminTotp(code))) {
        await recordAdminAuthEvent(request, "login_failed");
        return NextResponse.json({ ok: false, error: "Incorrect authenticator code." }, {
          status: 401, headers: { "Cache-Control": "no-store" }
        });
      }
    }

    await recordAdminAuthEvent(request, "login_succeeded");
    const token = await createUsageSessionToken();
    const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(USAGE_SESSION_COOKIE, token, cookieOptions);
    return response;
  } catch {
    return NextResponse.json({ ok: false, error: "Authentication temporarily unavailable." }, {
      status: 503, headers: { "Cache-Control": "no-store" }
    });
  }
}

export async function DELETE(request: Request) {
  const cookieStore = await import("next/headers").then((m) => m.cookies());
  const token = cookieStore.get(USAGE_SESSION_COOKIE)?.value ?? "";
  try { await recordAdminAuthEvent(request, "logout"); } catch { /* Keep logout independent of audit availability. */ }
  try { await revokeUsageSession(token); } catch { /* The browser cookie is still cleared; an unrevoked token expires within 12 hours. */ }
  const response = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(USAGE_SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
