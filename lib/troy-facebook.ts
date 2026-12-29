import { getEventOddsRows } from "./bsd";
import { getFixtureKickoff, isFinalFixture } from "./fixture-lifecycle";
import { getSupabaseAdmin } from "./supabase";
import { buildTroyFacebookPost, isNewConfirmedFixture, shouldRetryFailedFacebookPost } from "./facebook-post";

const TROY_PUBLISH_URL = "https://www.didtroyplay.com/api/facebook/auto-publish";

type PublishStatus =
  | "published"
  | "already_claimed"
  | "not_new"
  | "disabled"
  | "invalid_fixture"
  | "ledger_error"
  | "failed"
  | "needs_review"
  | "published_ledger_update_failed";

type PublishResult = { status: PublishStatus; postId?: string };
type PublishOptions = { retryFailedOnly?: boolean };

function shortError(value: unknown): string {
  const message = value instanceof Error ? value.message : String(value ?? "Unknown error");
  return message.replace(/\s+/g, " ").trim().slice(0, 500);
}

async function callTroyPublisher(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  status?: string;
  body?: Record<string, any>;
  message?: string;
}> {
  const secret = process.env.TROY_FACEBOOK_PUBLISH_SECRET?.trim() ?? "";
  if (!secret) return { ok: false, status: "disabled", message: "TROY_FACEBOOK_PUBLISH_SECRET is not configured." };

  try {
    const response = await fetch(TROY_PUBLISH_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store"
    });
    let body: Record<string, any> = {};
    try {
      body = await response.json();
    } catch {
      body = {};
    }
    if (!response.ok && body.status !== "disabled") {
      return {
        ok: false,
        status: response.status >= 500 || response.status === 429 || response.status === 408
          ? "needs_review" : "failed",
        body,
        message: shortError(body.error_message ?? body.error ?? `Troy publisher returned HTTP ${response.status}.`)
      };
    }
    return { ok: body.ok === true, status: body.status, body, message: body.error_message ?? body.error };
  } catch (error) {
    return { ok: false, status: "needs_review", message: shortError(error) };
  }
}

export async function publishTroyFacebookMatchResult(
  fixture: Record<string, any>,
  playerName = "Troy Parrott",
  options: PublishOptions = {}
): Promise<PublishResult> {
  const id = Number(fixture?.id ?? fixture?.event_id);
  const kickoff = getFixtureKickoff(fixture);
  if (!Number.isSafeInteger(id) || id <= 0 || !kickoff || !isFinalFixture(fixture, id)) {
    return { status: "invalid_fixture" };
  }

  const supabase = getSupabaseAdmin();
  let existingPost: any = null;
  if (options.retryFailedOnly) {
    const { data, error } = await supabase
      .from("troy_facebook_page_posts")
      .select("status,attempt_count,token_fingerprint")
      .eq("fixture_id", id)
      .eq("kickoff_at", kickoff)
      .maybeSingle();
    if (error) {
      console.error("TROY_FACEBOOK_POST_RETRY_LOOKUP_FAILED", { fixtureId: id, message: shortError(error.message) });
      return { status: "ledger_error" };
    }
    existingPost = data;
    if (!existingPost || existingPost.status !== "failed") return { status: "already_claimed" };
  } else {
    const { data, error } = await supabase
      .from("troy_facebook_page_posts")
      .select("status")
      .eq("fixture_id", id)
      .eq("kickoff_at", kickoff)
      .maybeSingle();
    if (error) {
      console.error("TROY_FACEBOOK_POST_LEDGER_LOOKUP_FAILED", { fixtureId: id, message: shortError(error.message) });
      return { status: "ledger_error" };
    }
    if (data) return { status: "already_claimed" };
  }

  const fingerprintResult = await callTroyPublisher({ action: "fingerprint" });
  if (!fingerprintResult.ok || !fingerprintResult.body?.token_fingerprint || !fingerprintResult.body?.page_id) {
    const status = fingerprintResult.status === "disabled" ? "disabled" : "failed";
    console.error("TROY_FACEBOOK_PUBLISHER_UNAVAILABLE", {
      fixtureId: id,
      status,
      message: fingerprintResult.message ?? null
    });
    return { status };
  }

  const tokenFingerprint = String(fingerprintResult.body.token_fingerprint);
  const pageId = String(fingerprintResult.body.page_id);

  if (options.retryFailedOnly && !shouldRetryFailedFacebookPost(
    existingPost?.status,
    existingPost?.token_fingerprint,
    tokenFingerprint
  )) {
    return { status: "already_claimed" };
  }

  let oddsRows: any[] = [];
  try {
    const oddsPayload = await getEventOddsRows(id, "1x2");
    if (Array.isArray(oddsPayload?.results)) oddsRows = oddsPayload.results;
    else if (Array.isArray(oddsPayload?.data)) oddsRows = oddsPayload.data;
    else if (Array.isArray(oddsPayload)) oddsRows = oddsPayload;
  } catch (error) {
    console.error("TROY_FACEBOOK_PREMATCH_ODDS_LOOKUP_FAILED", {
      fixtureId: id,
      message: shortError(error)
    });
  }

  const post = buildTroyFacebookPost(fixture, oddsRows, playerName);

  if (options.retryFailedOnly) {
    const { data: retryClaim, error: retryError } = await supabase
      .from("troy_facebook_page_posts")
      .update({
        page_id: pageId,
        status: "pending",
        message: post.message,
        error_message: null,
        token_fingerprint: tokenFingerprint,
        attempt_count: Number(existingPost.attempt_count) + 1,
        updated_at: new Date().toISOString()
      })
      .eq("fixture_id", id)
      .eq("kickoff_at", kickoff)
      .eq("status", "failed")
      .eq("attempt_count", Number(existingPost.attempt_count))
      .select("fixture_id")
      .maybeSingle();

    if (retryError) {
      console.error("TROY_FACEBOOK_POST_RETRY_CLAIM_FAILED", { fixtureId: id, message: shortError(retryError.message) });
      return { status: "ledger_error" };
    }
    if (!retryClaim) return { status: "already_claimed" };
  } else {
    const { error: claimError } = await supabase.from("troy_facebook_page_posts").insert({
      fixture_id: id,
      kickoff_at: kickoff,
      page_id: pageId,
      status: "pending",
      message: post.message,
      attempt_count: 1,
      token_fingerprint: tokenFingerprint
    });
    if (claimError) {
      if (claimError.code === "23505") return { status: "already_claimed" };
      console.error("TROY_FACEBOOK_POST_LEDGER_INSERT_FAILED", { fixtureId: id, message: shortError(claimError.message) });
      return { status: "ledger_error" };
    }
  }

  const publishResult = await callTroyPublisher({
    action: "publish",
    fixture_id: id,
    kickoff_at: kickoff,
    message: post.message,
    link: post.link
  });

  if (!publishResult.ok || !publishResult.body?.post_id) {
    const errorMessage = shortError(publishResult.body?.error_message ?? publishResult.message ?? "Troy's Facebook Page rejected the post.");
    const status = publishResult.body?.status === "needs_review" || publishResult.status === "needs_review"
      ? "needs_review" : "failed";
    const { error: updateError } = await supabase.from("troy_facebook_page_posts").update({
      status,
      error_message: errorMessage,
      updated_at: new Date().toISOString()
    }).eq("fixture_id", id).eq("kickoff_at", kickoff);
    if (updateError) console.error("TROY_FACEBOOK_POST_FAILURE_LOG_UPDATE_FAILED", { fixtureId: id, message: shortError(updateError.message) });
    console.error("TROY_FACEBOOK_POST_REJECTED", { fixtureId: id, status, message: errorMessage });
    return { status };
  }

  const postId = String(publishResult.body.post_id);
  const { error: updateError } = await supabase.from("troy_facebook_page_posts").update({
    status: "published",
    facebook_post_id: postId,
    error_message: null,
    published_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }).eq("fixture_id", id).eq("kickoff_at", kickoff);

  if (updateError) {
    console.error("TROY_FACEBOOK_POST_SUCCEEDED_LEDGER_UPDATE_FAILED", { fixtureId: id, postId, message: shortError(updateError.message) });
    return { status: "published_ledger_update_failed", postId };
  }

  console.info("TROY_FACEBOOK_POST_PUBLISHED", { fixtureId: id, postId });
  return { status: "published", postId };
}

export async function maybePublishTroyFacebookMatchResult(
  previousFixture: Record<string, any> | null | undefined,
  currentFixture: Record<string, any> | null | undefined
): Promise<PublishResult> {
  const isNewFixture = isNewConfirmedFixture(previousFixture, currentFixture);
  const previousId = Number(previousFixture?.id ?? previousFixture?.event_id);
  const currentId = Number(currentFixture?.id ?? currentFixture?.event_id);
  const previousKickoff = getFixtureKickoff(previousFixture);
  const currentKickoff = getFixtureKickoff(currentFixture);
  const isSameFixtureInstance = previousId > 0 && previousId === currentId &&
    Boolean(previousKickoff && currentKickoff) &&
    Math.abs(Date.parse(previousKickoff!) - Date.parse(currentKickoff!)) < 60_000;

  if (!isNewFixture && !isSameFixtureInstance) return { status: "not_new" };
  return publishTroyFacebookMatchResult(currentFixture as Record<string, any>, "Troy Parrott", {
    retryFailedOnly: !isNewFixture
  });
}
