import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { createDraftSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const drafts = await prisma.publishJob.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: {
      page: {
        select: { id: true, pageId: true, name: true },
      },
    },
  });

  return NextResponse.json({ drafts });
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "POST /api/drafts" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = checkRateLimit(`drafts-create:${user.id}`, 40, 60_000);
  if (!rl.allowed) {
    logAudit("RATE_LIMIT_HIT", { userId: user.id, ip, outcome: "denied", meta: { route: "POST /api/drafts" } });
    return NextResponse.json({ error: "Too many requests. Please slow down." }, { status: 429 });
  }

  const parsed = createDraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid draft payload." },
      { status: 400 },
    );
  }

  // Enforce ownership: the target Facebook Page must belong to the authenticated user
  const page = await prisma.facebookPage.findFirst({
    where: { id: parsed.data.pageRecordId, userId: user.id },
    select: { id: true, name: true, pageId: true },
  });
  if (!page) {
    return NextResponse.json({ error: "Selected Facebook Page not found." }, { status: 404 });
  }

  const draft = await prisma.publishJob.create({
    data: {
      userId: user.id,
      pageRecordId: page.id,
      title: parsed.data.title,
      caption: parsed.data.caption,
      format: parsed.data.format,
      mediaUrl: parsed.data.mediaUrl ?? null,
      watermarkText: parsed.data.watermarkText ?? null,
      scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null,
      // Always force DRAFT server-side; never trust client-supplied status or metaPostId
      status: "DRAFT",
      metaPostId: null,
      publishedAt: null,
    },
    include: {
      page: { select: { id: true, pageId: true, name: true } },
    },
  });

  logAudit("DRAFT_CREATE", { userId: user.id, ip, outcome: "ok", meta: { draftId: draft.id, format: draft.format } });
  return NextResponse.json({ draft }, { status: 201 });
}

