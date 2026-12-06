import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../lib/supabase";
import { getEventOddsRows } from "../../../lib/bsd";
import { buildHamzaFacebookPost } from "../../../lib/facebook-post";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// One-time, protected republishing route for the requested existing West Ham fixture.
// This deliberately does not call the normal fixture publisher or change its
// one-post-per-fixture idempotency ledger.
export async function GET(request: Request) {
  const expected = process.env.FACEBOOK_MANUAL_REPOST_SECRET ?? "";
  const supplied = new URL(request.url).searchParams.get("key") ?? "";
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  if (!a.length || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  try {
    const { data, error } = await getSupabaseAdmin()
      .from("player_page")
      .select("player_id, player_name, last_fixture")
      .eq("id", 1)
      .single();

    if (error || !data?.last_fixture) {
      return NextResponse.json({ ok: false, error: "Latest fixture unavailable." }, { status: 500 });
    }

    const fixture = data.last_fixture;
    const fixtureId = Number(fixture?.id ?? fixture?.event_id);
    if (fixtureId !== 214198 || String(fixture?.status ?? "").toLowerCase() !== "finished") {
      return NextResponse.json({ ok: false, error: "Stored latest fixture does not match the requested finished West Ham fixture." }, { status: 409 });
    }

    const [oddsPayload] = await Promise.all([
      getEventOddsRows(fixtureId, "1x2")
    ]);
    const oddsRows = Array.isArray(oddsPayload?.results)
      ? oddsPayload.results
      : Array.isArray(oddsPayload?.data)
        ? oddsPayload.data
        : Array.isArray(oddsPayload)
          ? oddsPayload
          : [];

    const post = buildHamzaFacebookPost(
      fixture,
      oddsRows,
      data.player_name || "Hamza Choudhury"
    );

    const pageId = process.env.FACEBOOK_PAGE_ID?.trim() ?? "";
    const pageAccessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim() ?? "";
    if (!pageId || !pageAccessToken) {
      return NextResponse.json({ ok: false, error: "Facebook Page credentials are not configured." }, { status: 503 });
    }

    const form = new URLSearchParams({
      message: post.message,
      link: post.link,
      access_token: pageAccessToken
    });
    const response = await fetch(`https://graph.facebook.com/v27.0/${pageId}/feed`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(20000)
    });

    let payload: any = {};
    try { payload = await response.json(); } catch { payload = {}; }
    const postId = typeof payload?.id === "string" ? payload.id : "";

    if (!response.ok || !postId) {
      console.error("FACEBOOK_MANUAL_REPOST_REJECTED", {
        fixtureId,
        httpStatus: response.status,
        message: payload?.error?.message ?? "Facebook did not return a post ID."
      });
      return NextResponse.json({ ok: false, error: payload?.error?.message ?? "Facebook rejected the post." }, { status: 502 });
    }

    console.info("FACEBOOK_MANUAL_REPOST_PUBLISHED", { fixtureId, postId });
    return NextResponse.json({
      ok: true,
      fixture_id: fixtureId,
      post_id: postId,
      message: post.message
    });
  } catch (error) {
    console.error("FACEBOOK_MANUAL_REPOST_FAILED", error instanceof Error ? error.message : "Unknown error.");
    return NextResponse.json({ ok: false, error: "Manual Facebook post failed." }, { status: 500 });
  }
}
