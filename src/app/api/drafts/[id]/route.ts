import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { updateDraftSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const draft = await prisma.publishJob.findFirst({
    where: { id, userId: user.id },
    include: { page: { select: { id: true, pageId: true, name: true } } },
  });
  if (!draft) {
    return NextResponse.json({ error: "Draft not found." }, { status: 404 });
  }

  return NextResponse.json({ draft });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "PATCH /api/drafts/[id]" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.publishJob.findFirst({
    where: { id, userId: user.id },
    select: { id: true, status: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Draft not found." }, { status: 404 });
  }
  if (existing.status === "PUBLISHED") {
    return NextResponse.json({ error: "Published posts cannot be edited here." }, { status: 409 });
  }

  const parsed = updateDraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload." },
      { status: 400 },
    );
  }

  if (parsed.data.pageRecordId) {
    const ownedPage = await prisma.facebookPage.findFirst({
      where: { id: parsed.data.pageRecordId, userId: user.id },
      select: { id: true },
    });
    if (!ownedPage) {
      return NextResponse.json({ error: "Selected Facebook Page not found." }, { status: 404 });
    }
  }

  const draft = await prisma.publishJob.update({
    where: { id: existing.id },
    data: {
      pageRecordId: parsed.data.pageRecordId,
      title: parsed.data.title,
      caption: parsed.data.caption,
      format: parsed.data.format,
      mediaUrl: parsed.data.mediaUrl,
      watermarkText: parsed.data.watermarkText,
      scheduledAt:
        parsed.data.scheduledAt === undefined
          ? undefined
          : parsed.data.scheduledAt === null
            ? null
            : new Date(parsed.data.scheduledAt),
    },
    include: { page: { select: { id: true, pageId: true, name: true } } },
  });

  logAudit("DRAFT_UPDATE", { userId: user.id, ip, outcome: "ok", meta: { draftId: draft.id } });
  return NextResponse.json({ draft });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "DELETE /api/drafts/[id]" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const deleted = await prisma.publishJob.deleteMany({
    where: { id, userId: user.id },
  });

  if (deleted.count === 0) {
    return NextResponse.json({ error: "Draft not found." }, { status: 404 });
  }

  logAudit("DRAFT_DELETE", { userId: user.id, ip, outcome: "ok", meta: { draftId: id } });
  return NextResponse.json({ ok: true });
}

