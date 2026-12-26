import { createHash, timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildAlexFacebookPost, type AlexFacebookMatch } from "@/lib/alex-facebook-post";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type LedgerRow = {
  canonical_key: string;
  status: "pending" | "published" | "failed" | "needs_review";
  message: string;
  message_hash: string;
  facebook_post_id: string | null;
  attempt_count: number;
  token_fingerprint: string | null;
  facebook_photo_id: string | null;
  image_url: string | null;
};

function shortError(value: unknown): string {
  const message = value instanceof Error ? value.message : String(value ?? "Unknown error");
  return message.replace(/\s+/g, " ").trim().slice(0, 500);
}

function constantTimeEquals(candidate: string, expected: string): boolean {
  const provided = Buffer.from(candidate);
  const known = Buffer.from(expected);
  return provided.length === known.length && timingSafeEqual(provided, known);
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function uploadUnpublishedPhoto(
  pageId: string,
  accessToken: string,
  imageUrl: string
): Promise<{ ok: true; photoId: string } | { ok: false; error: string; ambiguous?: boolean }> {
  const form = new URLSearchParams({
    url: imageUrl,
    published: "false",
    access_token: accessToken
  });

  try {
    const response = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(pageId)}/photos`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(20_000)
    });

    let body: any = {};
    try {
      body = await response.json();
    } catch {
      body = {};
    }

    const photoId = typeof body?.id === "string" ? body.id : "";
    if (!response.ok || body?.error || !photoId) {
      return {
        ok: false,
        error: shortError(body?.error?.error_user_msg ?? body?.error?.message ??
          `Facebook photo upload returned HTTP ${response.status} without a photo ID.`),
        ambiguous: response.status >= 500 || response.status === 429 || response.status === 408
      };
    }

    return { ok: true, photoId };
  } catch (error) {
    return { ok: false, error: shortError(error), ambiguous: true };
  }
}

async function graphRequest(
  pageId: string,
  accessToken: string,
  message: string,
  imageUrl: string,
  existingPostId?: string | null,
  reusablePhotoId?: string | null
): Promise<{ ok: boolean; postId?: string; photoId?: string; error?: string; ambiguous?: boolean }> {
  // Reuse the current photo when only the caption has changed. When the result
  // changes from win to loss (or vice versa), upload the corresponding new
  // image and replace the attachment on the existing Page post.
  let photoId = reusablePhotoId ?? "";
  if (!photoId) {
    const upload = await uploadUnpublishedPhoto(pageId, accessToken, imageUrl);
    if (!upload.ok) return upload;
    photoId = upload.photoId;
  }

  const form = new URLSearchParams({
    message,
    access_token: accessToken
  });
  if (!existingPostId) {
    form.set("attached_media[0]", JSON.stringify({ media_fbid: photoId }));
  }
  const path = existingPostId
    ? encodeURIComponent(existingPostId)
    : `${encodeURIComponent(pageId)}/feed`;

  try {
    const response = await fetch(`https://graph.facebook.com/v27.0/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
      signal: AbortSignal.timeout(20_000)
    });

    let body: any = {};
    try {
      body = await response.json();
    } catch {
      body = {};
    }

    if (!response.ok || body?.error) {
      return {
        ok: false,
        error: shortError(body?.error?.error_user_msg ?? body?.error?.message ?? `Facebook Graph API returned HTTP ${response.status}.`),
        ambiguous: response.status >= 500 || response.status === 429 || response.status === 408
      };
    }

    if (existingPostId) {
      if (body?.success === false) {
        return { ok: false, error: "Facebook did not confirm the post update." };
      }
      return { ok: true, postId: existingPostId, photoId };
    }

    const postId = typeof body?.id === "string" ? body.id : "";
    if (!postId) {
      return { ok: false, error: "Facebook returned no post ID after the create request.", ambiguous: true };
    }

    return { ok: true, postId, photoId };
  } catch (error) {
    return { ok: false, error: shortError(error), ambiguous: true };
  }
}
async function deleteFacebookPost(
  postId: string,
  accessToken: string
): Promise<{ ok: boolean; error?: string; ambiguous?: boolean }> {
  try {
    const params = new URLSearchParams({ access_token: accessToken });
    const response = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(postId)}?${params.toString()}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(20_000)
    });
    let body: any = {};
    try { body = await response.json(); } catch { body = {}; }
    if (!response.ok || body?.error || body?.success === false) {
      return {
        ok: false,
        error: shortError(body?.error?.error_user_msg ?? body?.error?.message ?? `Facebook post deletion returned HTTP ${response.status}.`),
        ambiguous: response.status >= 500 || response.status === 429 || response.status === 408
      };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: shortError(error), ambiguous: true };
  }
}

async function updateLedger(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  canonicalKey: string,
  values: Record<string, unknown>
) {
  return supabase.from("alex_facebook_posts").update({
    ...values,
    updated_at: new Date().toISOString()
  }).eq("canonical_key", canonicalKey);
}

async function publishOrUpdateMatch(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  match: AlexFacebookMatch,
  pageId: string,
  pageAccessToken: string,
  tokenFingerprint: string
): Promise<"published" | "updated" | "already_published" | "skipped" | "needs_review" | "failed"> {
  const canonicalKey = typeof match.canonical_key === "string" ? match.canonical_key.trim() : "";
  const post = buildAlexFacebookPost(match);
  if (!canonicalKey || !post) return "skipped";

  const messageHash = hash(JSON.stringify({ message: post.message, imageUrl: post.imageUrl }));
  const { data: existing, error: lookupError } = await supabase
    .from("alex_facebook_posts")
    .select("canonical_key,status,message,message_hash,facebook_post_id,attempt_count,token_fingerprint,facebook_photo_id,image_url")
    .eq("canonical_key", canonicalKey)
    .maybeSingle();

  if (lookupError) {
    console.error("ALEX_FACEBOOK_LEDGER_LOOKUP_FAILED", { canonicalKey, error: shortError(lookupError.message) });
    return "needs_review";
  }

  let postId: string | null = null;
  let reusablePhotoId: string | null = null;
  let isUpdate = false;
  let replaceExistingPost = false;
  let shouldCreate = false;

  if (!existing) {
    const { error: insertError } = await supabase.from("alex_facebook_posts").insert({
      canonical_key: canonicalKey,
      status: "pending",
      page_id: pageId,
      message: post.message,
      message_hash: messageHash,
      attempt_count: 1,
      token_fingerprint: tokenFingerprint,
      image_url: null,
      facebook_photo_id: null
    });

    if (insertError) {
      if (insertError.code === "23505") return "skipped";
      console.error("ALEX_FACEBOOK_LEDGER_INSERT_FAILED", { canonicalKey, error: shortError(insertError.message) });
      return "needs_review";
    }
    shouldCreate = true;
  } else {
    const row = existing as LedgerRow;
    postId = row.facebook_post_id ?? null;

    if (row.status === "published" && row.message_hash === messageHash) {
      return "already_published";
    }

    if (postId) {
      // Keep the same Page post when only its caption changes. Facebook does
      // not support replacing an existing feed attachment reliably, so a
      // result correction that changes happy/sad artwork creates a replacement
      // photo post first and removes the old post only after the new one exists.
      const sameAttachedImage = row.image_url === post.imageUrl && Boolean(row.facebook_photo_id);
      reusablePhotoId = sameAttachedImage ? row.facebook_photo_id : null;
      replaceExistingPost = !sameAttachedImage;
      const { data: claim, error: claimError } = await supabase
        .from("alex_facebook_posts")
        .update({
          status: "pending",
          page_id: pageId,
          message: post.message,
          message_hash: messageHash,
          error_message: null,
          token_fingerprint: tokenFingerprint,
          attempt_count: Number(row.attempt_count || 0) + 1,
          updated_at: new Date().toISOString()
        })
        .eq("canonical_key", canonicalKey)
        .eq("message_hash", row.message_hash)
        .select("canonical_key")
        .maybeSingle();

      if (claimError) {
        console.error("ALEX_FACEBOOK_UPDATE_CLAIM_FAILED", { canonicalKey, error: shortError(claimError.message) });
        return "needs_review";
      }
      if (!claim) return "skipped";
      isUpdate = sameAttachedImage;
    } else {
      // A pending/ambiguous creation without a Facebook post ID must never be
      // blindly retried: Facebook may have accepted the earlier request.
      if (row.status === "pending" || row.status === "needs_review") return "needs_review";

      // Retry a definitively rejected create only after its content or Page token
      // has changed, matching the existing Hamza publisher's conservative policy.
      if (row.status === "failed" &&
          row.message_hash === messageHash &&
          row.token_fingerprint === tokenFingerprint) {
        return "failed";
      }

      const { data: retryClaim, error: retryError } = await supabase
        .from("alex_facebook_posts")
        .update({
          status: "pending",
          page_id: pageId,
          message: post.message,
          message_hash: messageHash,
          error_message: null,
          token_fingerprint: tokenFingerprint,
          attempt_count: Number(row.attempt_count || 0) + 1,
          updated_at: new Date().toISOString()
        })
        .eq("canonical_key", canonicalKey)
        .eq("status", "failed")
        .eq("message_hash", row.message_hash)
        .select("canonical_key")
        .maybeSingle();

      if (retryError || !retryClaim) {
        if (retryError) console.error("ALEX_FACEBOOK_RETRY_CLAIM_FAILED", { canonicalKey, error: shortError(retryError.message) });
        return "skipped";
      }
      shouldCreate = true;
    }
  }

  const result = await graphRequest(
    pageId,
    pageAccessToken,
    post.message,
    post.imageUrl,
    isUpdate ? postId : null,
    isUpdate ? reusablePhotoId : null
  );
  if (!result.ok) {
    const status = result.ambiguous || isUpdate ? "needs_review" : "failed";
    const { error: ledgerError } = await updateLedger(supabase, canonicalKey, {
      status,
      error_message: result.error ?? "Facebook publishing failed."
    });
    if (ledgerError) {
      console.error("ALEX_FACEBOOK_FAILURE_LEDGER_UPDATE_FAILED", { canonicalKey, error: shortError(ledgerError.message) });
    }
    console.error("ALEX_FACEBOOK_GRAPH_REQUEST_FAILED", { canonicalKey, status, error: result.error });
    return status;
  }

  if (replaceExistingPost && postId) {
    // Record the replacement ID before removing the previous post. If a later
    // database update fails, the next refresh can still find and edit the new
    // post instead of creating a duplicate.
    const { error: replacementClaimError } = await updateLedger(supabase, canonicalKey, {
      status: "pending",
      page_id: pageId,
      message: post.message,
      message_hash: messageHash,
      facebook_post_id: result.postId,
      facebook_photo_id: result.photoId,
      image_url: post.imageUrl,
      error_message: "Replacement photo post created; previous post removal is in progress.",
      token_fingerprint: tokenFingerprint
    });
    if (replacementClaimError) {
      console.error("ALEX_FACEBOOK_REPLACEMENT_CLAIM_FAILED", {
        canonicalKey,
        newPostId: result.postId,
        oldPostId: postId,
        error: shortError(replacementClaimError.message)
      });
      return "needs_review";
    }

    const deletion = await deleteFacebookPost(postId, pageAccessToken);
    if (!deletion.ok) {
      const { error: replacementLedgerError } = await updateLedger(supabase, canonicalKey, {
        status: "needs_review",
        page_id: pageId,
        message: post.message,
        message_hash: messageHash,
        facebook_post_id: result.postId,
        facebook_photo_id: result.photoId,
        image_url: post.imageUrl,
        error_message: `Replacement photo post was published, but the previous post could not be removed: ${deletion.error ?? "Unknown deletion error"}`,
        token_fingerprint: tokenFingerprint
      });
      if (replacementLedgerError) {
        console.error("ALEX_FACEBOOK_REPLACEMENT_LEDGER_UPDATE_FAILED", { canonicalKey, postId: result.postId, error: shortError(replacementLedgerError.message) });
      }
      console.error("ALEX_FACEBOOK_OLD_POST_DELETE_FAILED", { canonicalKey, oldPostId: postId, newPostId: result.postId, error: deletion.error });
      return "needs_review";
    }
  }

  const now = new Date().toISOString();
  const { error: successLedgerError } = await updateLedger(supabase, canonicalKey, {
    status: "published",
    page_id: pageId,
    message: post.message,
    message_hash: messageHash,
    facebook_post_id: result.postId,
    facebook_photo_id: result.photoId,
    image_url: post.imageUrl,
    error_message: null,
    token_fingerprint: tokenFingerprint,
    ...(isUpdate ? {} : { published_at: now })
  });

  if (successLedgerError) {
    // The row remains pending with the Facebook post ID unavailable; do not risk
    // a duplicate create on the next polling cycle.
    console.error("ALEX_FACEBOOK_SUCCESS_LEDGER_UPDATE_FAILED", {
      canonicalKey,
      postId: result.postId,
      error: shortError(successLedgerError.message)
    });
    return "needs_review";
  }

  if (isUpdate) {
    console.info("ALEX_FACEBOOK_POST_UPDATED", { canonicalKey, postId: result.postId });
    return "updated";
  }

  console.info("ALEX_FACEBOOK_POST_PUBLISHED", { canonicalKey, postId: result.postId, createClaimed: shouldCreate });
  return "published";
}

export async function POST(request: Request) {
  const expectedSecret = process.env.ALEX_FACEBOOK_PUBLISH_SECRET?.trim() ?? "";
  const authorization = request.headers.get("authorization") ?? "";
  const candidate = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";

  if (!expectedSecret || !constantTimeEquals(candidate, expectedSecret)) {
    return Response.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  const pageId = process.env.ALEX_FACEBOOK_PAGE_ID?.trim() ?? "";
  const pageAccessToken = process.env.ALEX_FACEBOOK_PAGE_ACCESS_TOKEN?.trim() ?? "";
  if (!pageId || !/^\d+$/.test(pageId) || !pageAccessToken) {
    return Response.json({ ok: true, disabled: true, reason: "alex_page_credentials_not_configured" });
  }

  let body: { matches?: AlexFacebookMatch[] };
  try {
    body = await request.json() as { matches?: AlexFacebookMatch[] };
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  if (!Array.isArray(body.matches) || body.matches.length > 1000) {
    return Response.json({ ok: false, error: "The request must contain no more than 1,000 canonical match rows." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { data: config, error: configError } = await supabase
    .from("alex_facebook_publisher_config")
    .select("baseline_at,baseline_keys")
    .eq("player_key", "alex")
    .maybeSingle();

  if (configError) {
    console.error("ALEX_FACEBOOK_CONFIG_LOOKUP_FAILED", shortError(configError.message));
    return Response.json({ ok: false, error: "Could not load the Facebook publisher configuration." }, { status: 500 });
  }

  let baselineAt = typeof config?.baseline_at === "string" ? config.baseline_at : "";
  if (!baselineAt) {
    const baselineKeys = body.matches
      .filter(match => match?.category === "singles" && match?.state === "completed" && typeof match?.eala_won === "boolean")
      .map(match => String(match.canonical_key ?? "").trim())
      .filter(Boolean);

    const { error: baselineError } = await supabase.from("alex_facebook_publisher_config").insert({
      player_key: "alex",
      baseline_at: now,
      baseline_keys: baselineKeys
    });
    if (baselineError && baselineError.code !== "23505") {
      console.error("ALEX_FACEBOOK_BASELINE_CREATE_FAILED", shortError(baselineError.message));
      return Response.json({ ok: false, error: "Could not initialise the Facebook publishing baseline." }, { status: 500 });
    }

    const { data: baseline, error: baselineReadError } = await supabase
      .from("alex_facebook_publisher_config")
      .select("baseline_at,baseline_keys")
      .eq("player_key", "alex")
      .maybeSingle();

    if (baselineReadError || !baseline?.baseline_at) {
      return Response.json({ ok: false, error: "Could not read the Facebook publishing baseline." }, { status: 500 });
    }

    baselineAt = baseline.baseline_at;
    console.info("ALEX_FACEBOOK_BASELINE_INITIALISED", { baselineAt });
    return Response.json({
      ok: true,
      baselineInitialised: true,
      baselineMatches: Array.isArray(baseline.baseline_keys) ? baseline.baseline_keys.length : 0,
      published: 0,
      updated: 0
    });
  }

  const baselineKeys = Array.isArray(config?.baseline_keys)
    ? config.baseline_keys.filter((key: unknown): key is string => typeof key === "string")
    : [];
  const tokenFingerprint = hash(pageAccessToken);
  const counts = { published: 0, updated: 0, alreadyPublished: 0, skipped: 0, failed: 0, needsReview: 0 };

  for (const match of body.matches) {
    if (
      match?.category !== "singles" ||
      match?.state !== "completed" ||
      typeof match?.eala_won !== "boolean"
    ) {
      counts.skipped++;
      continue;
    }

    const canonicalKey = typeof match.canonical_key === "string" ? match.canonical_key.trim() : "";
    if (!canonicalKey || baselineKeys.includes(canonicalKey)) {
      counts.skipped++;
      continue;
    }

    const result = await publishOrUpdateMatch(supabase, match, pageId, pageAccessToken, tokenFingerprint);
    if (result === "published") counts.published++;
    else if (result === "updated") counts.updated++;
    else if (result === "already_published") counts.alreadyPublished++;
    else if (result === "failed") counts.failed++;
    else if (result === "needs_review") counts.needsReview++;
    else counts.skipped++;
  }

  return Response.json({ ok: true, baselineAt, ...counts });
}
