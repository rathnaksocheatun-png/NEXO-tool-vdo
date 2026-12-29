import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { isMetaPublishingEnabled } from "@/lib/meta";
import { prisma } from "@/lib/prisma";
import { buildPublishIdempotencyKey, getPublishingCapabilities } from "@/lib/publishing";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { getStorageStatus } from "@/lib/storage";
import { publishRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "POST /api/publish" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = checkRateLimit(`publish:${user.id}`, 10, 60_000);
  if (!rl.allowed) {
    logAudit("RATE_LIMIT_HIT", { userId: user.id, ip, outcome: "denied", meta: { route: "POST /api/publish" } });
    return NextResponse.json({ error: "Too many publish requests." }, { status: 429 });
  }

  const parsed = publishRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid publish request. Explicit confirmation is required." },
      { status: 400 },
    );
  }

  const draft = await prisma.publishJob.findFirst({
    where: { id: parsed.data.draftId, userId: user.id },
    include: { page: { select: { id: true, pageId: true, name: true, accessTokenEnc: true } } },
  });
  if (!draft) {
    return NextResponse.json({ error: "Draft not found." }, { status: 404 });
  }
  if (!draft.page.accessTokenEnc) {
    return NextResponse.json({ error: "Reconnect the Facebook Page before publishing." }, { status: 409 });
  }

  const publishingEnabled = isMetaPublishingEnabled();
  const storage = getStorageStatus();
  const idempotencyKey =
    parsed.data.idempotencyKey ||
    buildPublishIdempotencyKey({
      userId: user.id,
      draftId: draft.id,
      pageRecordId: draft.pageRecordId,
      scheduledAt: draft.scheduledAt?.toISOString() ?? null,
    });

  if (!publishingEnabled || !storage.configured) {
    logAudit("PUBLISH_ATTEMPT_BLOCKED", {
      userId: user.id,
      ip,
      outcome: "denied",
      meta: { draftId: draft.id, format: draft.format, publishingEnabled, storageConfigured: storage.configured },
    });
    return NextResponse.json(
      {
        error: "Live publishing is not enabled yet.",
        status: "approval_required",
        idempotencyKey,
        publishingEnabled,
        storageConfigured: storage.configured,
        capabilities: getPublishingCapabilities(publishingEnabled),
        note: "Publishing requires verified Meta App Review (pages_manage_posts), private object storage (S3-compatible), and META_PUBLISHING_ENABLED=true.",
      },
      { status: 503 },
    );
  }

  // Even when publishing flag is enabled, require a verified worker before executing Graph uploads
  return NextResponse.json(
    {
      error: "Scheduled/live publishing worker is not deployed in this environment.",
      status: "worker_not_configured",
      idempotencyKey,
      capabilities: getPublishingCapabilities(publishingEnabled),
    },
    { status: 503 },
  );
}

