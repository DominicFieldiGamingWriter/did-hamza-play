import { BsdApiCircuitOpenError } from "../../../lib/bsd-circuit-breaker";
import { backfillSeasonMatchArchive, getMatchArchiveStatus } from "../../../lib/match-archive";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const expectedSecret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  const suppliedSecret = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  const acceptedSecrets = [
    expectedSecret,
    process.env.SUPABASE_CRON_SECRET
  ].filter((secret): secret is string => Boolean(secret));
  return acceptedSecrets.length > 0 && acceptedSecrets.includes(suppliedSecret);
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  if (url.searchParams.get("status") === "1") {
    try {
      const status = await getMatchArchiveStatus();
      return NextResponse.json({ ok: true, ...status }, { headers: { "Cache-Control": "no-store, max-age=0" } });
    } catch (error) {
      return NextResponse.json(
        { ok: false, error: error instanceof Error ? error.message : "Archive status failed" },
        { status: 500 }
      );
    }
  }

  try {
    const result = await backfillSeasonMatchArchive();
    return NextResponse.json(
      {
        ok: true,
        ...result,
        build_sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    if (error instanceof BsdApiCircuitOpenError) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: "bsd_rate_limited",
        retry_at: error.retryAt,
        remaining: null,
        build_sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null
      });
    }
    console.error("Match archive backfill failed:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Backfill failed" },
      { status: 500 }
    );
  }
}
