import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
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

function encryptionKey() {
  const encoded = process.env.BSD_USAGE_TOTP_ENCRYPTION_KEY ?? "";
  const key = Buffer.from(encoded, "base64url");
  if (key.length !== 32) throw new Error("TOTP encryption key is not configured correctly.");
  return key;
}

function encryptTotpSecret(secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64url"), iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url") };
}

function decryptTotpSecret(row: Record<string, string | null>, prefix: "secret" | "pending") {
  const ciphertext = row[prefix + "_ciphertext"];
  const iv = row[prefix + "_iv"];
  const tag = row[prefix + "_tag"];
  if (!ciphertext || !iv || !tag) return null;
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

function base32Encode(buffer: Buffer) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0, output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { output += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, value = 0;
  const output: number[] = [];
  for (const char of input.toUpperCase().replace(/=+$/g, "")) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid authenticator secret.");
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { output.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(output);
}

function verifyTotp(secret: string, supplied: string) {
  if (!/^\\d{6}$/.test(supplied)) return false;
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 30000);
  for (let drift = -1; drift <= 1; drift++) {
    const data = Buffer.alloc(8);
    data.writeBigUInt64BE(BigInt(counter + drift));
    const digest = createHmac("sha1", key).update(data).digest();
    const offset = digest[digest.length - 1] & 15;
    const binary = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) |
      ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255);
    const code = String(binary % 1000000).padStart(6, "0");
    if (safeEqual(code, supplied)) return true;
  }
  return false;
}

export async function isTotpEnabled() {
  const { data, error } = await getSupabaseAdmin().rpc("admin_totp_status");
  if (error) throw new Error("Could not read authenticator status.");
  return data === true;
}

export async function beginTotpEnrollment() {
  const secret = base32Encode(randomBytes(20));
  const encrypted = encryptTotpSecret(secret);
  const { error } = await getSupabaseAdmin().rpc("admin_totp_set_pending", {
    p_ciphertext: encrypted.ciphertext, p_iv: encrypted.iv, p_tag: encrypted.tag
  });
  if (error) throw new Error("Could not save authenticator enrollment.");
  const label = encodeURIComponent("BSD API Usage Dashboard");
  const issuer = encodeURIComponent("Did Hamza Play");
  const uri = `otpauth://totp/${issuer}:${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
  return { secret, uri };
}

export async function verifyTotpEnrollment(code: string) {
  const { data, error } = await getSupabaseAdmin().rpc("admin_totp_get");
  if (error || !Array.isArray(data) || !data[0]) throw new Error("No pending authenticator enrollment.");
  const secret = decryptTotpSecret(data[0], "pending");
  if (!secret || !verifyTotp(secret, code)) return false;
  const { error: enableError } = await getSupabaseAdmin().rpc("admin_totp_enable_pending");
  if (enableError) throw new Error("Could not activate authenticator.");
  return true;
}

export async function verifyAdminTotp(code: string) {
  const { data, error } = await getSupabaseAdmin().rpc("admin_totp_get");
  if (error || !Array.isArray(data) || !data[0] || !data[0].enabled_at) return false;
  const secret = decryptTotpSecret(data[0], "secret");
  return Boolean(secret && verifyTotp(secret, code));
}

export async function revokeOtherUsageSessions() {
  const cookieStore = await cookies();
  const token = cookieStore.get(USAGE_SESSION_COOKIE)?.value ?? "";
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) throw new Error("No current admin session.");
  const { data, error } = await getSupabaseAdmin().rpc("admin_auth_revoke_other_sessions", {
    p_keep_hash: tokenHash(token)
  });
  if (error) throw new Error("Could not revoke other sessions.");
  return Number(data ?? 0);
}
