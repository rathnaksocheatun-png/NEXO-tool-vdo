import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { getMetaGraphApiVersion, getMetaGraphBaseUrl, redactMetaError } from "@/lib/meta";
import { decryptMetaToken } from "@/lib/token-crypto";
import { prisma } from "@/lib/prisma";
import { buildPublishIdempotencyKey } from "@/lib/publishing";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { getStorageStatus } from "@/lib/storage";
import { publishRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

type GraphPublishResult = {
  id?: string;
  post_id?: string;
  video_id?: string;
  upload_url?: string;
  success?: boolean;
  error?: { message?: string; code?: number; error_subcode?: number };
};

async function publishReel(params: {
  pageId: string;
  accessToken: string;
  mediaUrl: string;
  caption: string;
  title: string;
}) {
  const { pageId, accessToken, mediaUrl, caption, title } = params;
  const graphBase = getMetaGraphBaseUrl();
  const startParams = new URLSearchParams({
    access_token: accessToken,
    upload_phase: "START",
  });
  const startResponse = await fetch(`${graphBase}/${encodeURIComponent(pageId)}/video_reels`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: startParams.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  const startResult = (await startResponse.json().catch(() => ({}))) as GraphPublishResult;
  if (!startResponse.ok || startResult.error || !startResult.video_id) {
    throw new Error(redactMetaError(startResult.error?.message || "Meta could not start the Reel upload."));
  }

  const videoId = startResult.video_id;
  const uploadResponse = await fetch(
    `https://rupload.facebook.com/video-upload/${getMetaGraphApiVersion()}/${encodeURIComponent(videoId)}`,
    {
      method: "POST",
      headers: {
        Authorization: `OAuth ${accessToken}`,
        file_url: mediaUrl,
        "User-Agent": "NEXO",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    },
  );
  const uploadResult = (await uploadResponse.json().catch(() => ({}))) as GraphPublishResult;
  if (!uploadResponse.ok || uploadResult.error || uploadResult.success === false) {
    throw new Error(redactMetaError(uploadResult.error?.message || "Meta could not fetch the hosted Reel video."));
  }

  const finishParams = new URLSearchParams({
    access_token: accessToken,
    video_id: videoId,
    upload_phase: "FINISH",
    video_state: "PUBLISHED",
    description: caption,
  });
  if (title.trim()) finishParams.set("title", title.trim().slice(0, 140));
  const finishResponse = await fetch(`${graphBase}/${encodeURIComponent(pageId)}/video_reels`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: finishParams.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  const finishResult = (await finishResponse.json().catch(() => ({}))) as GraphPublishResult;
  if (!finishResponse.ok || finishResult.error || finishResult.success === false) {
    throw new Error(redactMetaError(finishResult.error?.message || "Meta could not finish publishing the Reel."));
  }

  return {
    videoId,
    postId: finishResult.post_id || finishResult.id || videoId,
  };
}


async function publishStory(params: {
  pageId: string;
  accessToken: string;
  mediaUrl: string;
}) {
  const { pageId, accessToken, mediaUrl } = params;
  const graphBase = getMetaGraphBaseUrl();
  const pathname = new URL(mediaUrl).pathname.toLowerCase();
  const extension = pathname.split(".").pop() || "";
  const isPhoto = ["jpg", "jpeg", "png", "gif"].includes(extension);

  if (isPhoto) {
    const uploadParams = new URLSearchParams({
      access_token: accessToken,
      url: mediaUrl,
      published: "false",
    });
    const uploadResponse = await fetch(
      `${graphBase}/${encodeURIComponent(pageId)}/photos`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: uploadParams.toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      },
    );
    const uploadResult = (await uploadResponse.json().catch(() => ({}))) as GraphPublishResult;
    if (!uploadResponse.ok || uploadResult.error || !uploadResult.id) {
      throw new Error(redactMetaError(uploadResult.error?.message || "Meta could not upload the Story photo."));
    }

    const storyParams = new URLSearchParams({
      access_token: accessToken,
      photo_id: uploadResult.id,
    });
    const storyResponse = await fetch(
      `${graphBase}/${encodeURIComponent(pageId)}/photo_stories`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: storyParams.toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      },
    );
    const storyResult = (await storyResponse.json().catch(() => ({}))) as GraphPublishResult;
    if (!storyResponse.ok || storyResult.error || !(storyResult.post_id || storyResult.id || storyResult.success)) {
      throw new Error(redactMetaError(storyResult.error?.message || "Meta could not publish the photo Story."));
    }
    return { postId: storyResult.post_id || storyResult.id || uploadResult.id };
  }

  if (!["mp4", "mov"].includes(extension)) {
    throw new Error("Facebook Stories support JPEG, PNG, GIF, MP4, or MOV media. Upload a supported file again.");
  }

  const startParams = new URLSearchParams({
    access_token: accessToken,
    upload_phase: "start",
  });
  const startResponse = await fetch(
    `${graphBase}/${encodeURIComponent(pageId)}/video_stories`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: startParams.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    },
  );
  const startResult = (await startResponse.json().catch(() => ({}))) as GraphPublishResult;
  if (!startResponse.ok || startResult.error || !startResult.video_id) {
    throw new Error(redactMetaError(startResult.error?.message || "Meta could not start the video Story upload."));
  }

  const uploadUrl = startResult.upload_url ||
    `https://rupload.facebook.com/video-upload/${getMetaGraphApiVersion()}/${encodeURIComponent(startResult.video_id)}`;
  const uploadResponse = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      file_url: mediaUrl,
      "User-Agent": "NEXO",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(120_000),
  });
  const uploadResult = (await uploadResponse.json().catch(() => ({}))) as GraphPublishResult;
  if (!uploadResponse.ok || uploadResult.error || uploadResult.success === false) {
    throw new Error(redactMetaError(uploadResult.error?.message || "Meta could not fetch the hosted Story video."));
  }

  const finishParams = new URLSearchParams({
    access_token: accessToken,
    video_id: startResult.video_id,
    upload_phase: "finish",
  });
  const finishResponse = await fetch(
    `${graphBase}/${encodeURIComponent(pageId)}/video_stories`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: finishParams.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    },
  );
  const finishResult = (await finishResponse.json().catch(() => ({}))) as GraphPublishResult;
  if (!finishResponse.ok || finishResult.error || !(finishResult.post_id || finishResult.id || finishResult.success)) {
    throw new Error(redactMetaError(finishResult.error?.message || "Meta could not finish publishing the video Story."));
  }
  return { postId: finishResult.post_id || finishResult.id || startResult.video_id };
}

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

  if (!["TEXT", "PHOTO", "VIDEO", "REEL", "STORY"].includes(draft.format)) {
    return NextResponse.json({ error: "Unsupported publishing format." }, { status: 422 });
  }
  if (draft.format !== "STORY" && !draft.caption.trim()) return NextResponse.json({ error: "Add a caption before publishing." }, { status: 400 });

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
    let postId: string;
    if (draft.format === "STORY") {\n      const story = await publishStory({ pageId: draft.page.pageId, accessToken, mediaUrl: draft.mediaUrl! });\n      postId = story.postId;\n    } else if (draft.format === "REEL") {
      const reel = await publishReel({
        pageId: draft.page.pageId,
        accessToken,
        mediaUrl: draft.mediaUrl!,
        caption: draft.caption,
        title: draft.title,
      });
      postId = reel.postId;
    } else {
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
      postId = result.id || result.post_id!;
    }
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
