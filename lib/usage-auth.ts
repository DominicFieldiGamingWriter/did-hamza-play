import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getSupabaseAdmin } from "./supabase";

export const USAGE_SESSION_COOKIE = "__Host-bsd_api_usage_session";
const SESSION_SECONDS = 12 * 60 * 60;

function dashboardPassword() {
  return process.env.BSD_USAGE_DASHBOARD_PASSWORD ?? "";
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyUsagePassword(candidate: string) {
  const expected = dashboardPassword();
  return Boolean(expected) && candidate.length <= 256 && safeEqual(candidate, expected);
}

export function getClientIpHash(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "unknown";
  const pepper = dashboardPassword();
  if (!pepper) throw new Error("BSD_USAGE_DASHBOARD_PASSWORD is not configured.");
  return createHmac("sha256", pepper).update(forwarded).digest("hex");
}

export async function recordAdminAuthEvent(request: Request, event: string) {
  const { error } = await getSupabaseAdmin().rpc("record_admin_auth_event", {
    p_ip_hash: getClientIpHash(request),
    p_event: event,
    p_user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null
  });
  if (error) throw new Error("Could not record admin authentication event.");
}

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createUsageSessionToken() {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_SECONDS * 1000).toISOString();
  const { error } = await getSupabaseAdmin().rpc("create_admin_auth_session", {
    p_token_hash: tokenHash(token),
    p_expires_at: expiresAt
  });
  if (error) throw new Error("Could not create admin session.");
  return token;
}

export async function revokeUsageSession(token: string) {
  if (!token) return;
  const { error } = await getSupabaseAdmin().rpc("revoke_admin_auth_session", {
    p_token_hash: tokenHash(token)
  });
  if (error) throw new Error("Could not revoke admin session.");
}

export async function hasUsageDashboardSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(USAGE_SESSION_COOKIE)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return false;
  const { data, error } = await getSupabaseAdmin().rpc("validate_admin_auth_session", {
    p_token_hash: tokenHash(token)
  });
  return !error && data === true;
}

export const USAGE_SESSION_SECONDS = SESSION_SECONDS;
