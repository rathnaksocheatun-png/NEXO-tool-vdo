import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { getMetaGraphBaseUrl, isMetaPublishingEnabled, redactMetaError } from "@/lib/meta";
import { decryptMetaToken } from "@/lib/token-crypto";
import { prisma } from "@/lib/prisma";
import { buildPublishIdempotencyKey } from "@/lib/publishing";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { getStorageStatus } from "@/lib/storage";
import { publishRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

type GraphPublishResult = { id?: string; post_id?: string; error?: { message?: string; code?: number; error_subcode?: number } };

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "POST /api/publish" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const rl = checkRateLimit(`publish:${user.id}`, 5, 60_000);
  if (!rl.allowed) {
    logAudit("RATE_LIMIT_HIT", { userId: user.id, ip, outcome: "denied", meta: { route: "POST /api/publish" } });
    return NextResponse.json({ error: "Too many publish requests. Please wait a minute." }, { status: 429 });
  }

  const parsed = publishRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid publish request. Confirm the destination Page." }, { status: 400 });
  }

  const draft = await prisma.publishJob.findFirst({
    where: { id: parsed.data.draftId, userId: user.id },
    include: { page: { select: { id: true, pageId: true, name: true, accessTokenEnc: true } } },
  });
  if (!draft) return NextResponse.json({ error: "Draft not found." }, { status: 404 });
  if (draft.status === "PUBLISHED" && draft.metaPostId) {
    return NextResponse.json({ status: "published", postId: draft.metaPostId, message: "This draft has already been published." });
  }
  if (!["DRAFT", "FAILED"].includes(draft.status)) {
    return NextResponse.json({ error: `This post is currently ${draft.status.toLowerCase()}.` }, { status: 409 });
  }
  if (!draft.page.accessTokenEnc) {
    return NextResponse.json({ error: "Reconnect the Facebook Page before publishing." }, { status: 409 });
  }

  const idempotencyKey = parsed.data.idempotencyKey || buildPublishIdempotencyKey({
    userId: user.id, draftId: draft.id, pageRecordId: draft.pageRecordId,
    scheduledAt: draft.scheduledAt?.toISOString() ?? null,
  });

  if (!isMetaPublishingEnabled()) {
    logAudit("PUBLISH_ATTEMPT_BLOCKED", { userId: user.id, ip, outcome: "denied", meta: { draftId: draft.id, reason: "publishing_disabled" } });
    return NextResponse.json({
      error: "Facebook publishing is locked until Meta App Review is approved and META_PUBLISHING_ENABLED is set to true.",
      status: "approval_required",
      idempotencyKey,
    }, { status: 503 });
  }

  if (!["TEXT", "PHOTO", "VIDEO"].includes(draft.format)) {
    return NextResponse.json({ error: "Publish Now currently supports Text, Photo, and Video posts. Reels and Stories need their own publishing flow." }, { status: 422 });
  }
  if (!draft.caption.trim()) return NextResponse.json({ error: "Add a caption before publishing." }, { status: 400 });

  const storage = getStorageStatus();
  if (draft.format !== "TEXT" && (!storage.configured || !draft.mediaUrl)) {
    return NextResponse.json({ error: "Upload and save the media before publishing this post." }, { status: 400 });
  }
  if (draft.mediaUrl) {
    try {
      const media = new URL(draft.mediaUrl);
      if (media.protocol !== "https:") throw new Error("HTTPS required");
    } catch {
      return NextResponse.json({ error: "The saved media URL is invalid. Please upload the media again." }, { status: 400 });
    }
  }

  const claimed = await prisma.publishJob.updateMany({
    where: { id: draft.id, userId: user.id, status: { in: ["DRAFT", "FAILED"] } },
    data: { status: "PUBLISHING" },
  });
  if (claimed.count !== 1) return NextResponse.json({ error: "This post is already being published. Refresh and check its status." }, { status: 409 });

  try {
    const accessToken = decryptMetaToken(draft.page.accessTokenEnc);
    const endpoint = draft.format === "TEXT" ? "feed" : draft.format === "PHOTO" ? "photos" : "videos";
    const params = new URLSearchParams({ access_token: accessToken });
    if (draft.format === "TEXT") params.set("message", draft.caption);
    if (draft.format === "PHOTO") {
      params.set("url", draft.mediaUrl!);
      params.set("caption", draft.caption);
    }
    if (draft.format === "VIDEO") {
      params.set("file_url", draft.mediaUrl!);
      params.set("description", draft.caption);
    }

    const response = await fetch(`${getMetaGraphBaseUrl()}/${encodeURIComponent(draft.page.pageId)}/${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });
    const result = (await response.json().catch(() => ({}))) as GraphPublishResult;
    if (!response.ok || result.error || !(result.id || result.post_id)) {
      throw new Error(redactMetaError(result.error?.message || "Meta did not confirm that the post was published."));
    }

    const postId = result.id || result.post_id!;
    await prisma.publishJob.update({
      where: { id: draft.id },
      data: { status: "PUBLISHED", metaPostId: postId, publishedAt: new Date() },
    });
    logAudit("PUBLISH_SUCCESS", { userId: user.id, ip, outcome: "ok", meta: { draftId: draft.id, pageId: draft.page.pageId, format: draft.format, postId } });
    return NextResponse.json({ status: "published", postId, pageName: draft.page.name, message: "Your post was published to Facebook." });
  } catch (error) {
    const message = error instanceof Error ? redactMetaError(error.message) : "Facebook publishing failed.";
    await prisma.publishJob.update({ where: { id: draft.id }, data: { status: "FAILED" } }).catch(() => undefined);
    logAudit("PUBLISH_FAILED", { userId: user.id, ip, outcome: "error", meta: { draftId: draft.id, format: draft.format, reason: message } });
    return NextResponse.json({ error: message, status: "failed" }, { status: 502 });
  }
}
