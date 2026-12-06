import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "../../../lib/supabase";
import { publishHamzaFacebookMatchResult } from "../../../lib/facebook";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Temporary, one-purpose trigger for the user's requested sample post.
// Remove this route after the post has been sent.
export async function GET(request: Request) {
  const expected = process.env.FACEBOOK_MANUAL_POST_SECRET ?? "";
  const supplied = new URL(request.url).searchParams.get("key") ?? "";

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  const authorised = expectedBuffer.length > 0 &&
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer);

  if (!authorised) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  try {
    const { data, error } = await getSupabaseAdmin()
      .from("player_page")
      .select("player_id, player_name, last_fixture")
      .eq("id", 1)
      .single();

    if (error || !data?.last_fixture) {
      return NextResponse.json(
        { ok: false, error: error?.message ?? "No latest fixture is available." },
        { status: 500 }
      );
    }

    const playerId = Number(data.player_id);
    if (!Number.isSafeInteger(playerId) || playerId <= 0) {
      return NextResponse.json({ ok: false, error: "Invalid player configuration." }, { status: 500 });
    }

    const result = await publishHamzaFacebookMatchResult(
      data.last_fixture,
      playerId,
      data.player_name || "Hamza Choudhury"
    );

    return NextResponse.json({
      ok: result.status === "published",
      fixture_id: data.last_fixture.id ?? data.last_fixture.event_id,
      status: result.status,
      post_id: "postId" in result ? result.postId : null
    }, { status: result.status === "published" || result.status === "already_claimed" ? 200 : 502 });
  } catch (error) {
    console.error("FACEBOOK_MANUAL_SAMPLE_POST_FAILED", error instanceof Error ? error.message : "Unknown error.");
    return NextResponse.json({ ok: false, error: "The sample post could not be completed." }, { status: 500 });
  }
}
