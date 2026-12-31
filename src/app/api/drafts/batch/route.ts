import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { createDraftSchema } from "@/lib/validation";

export const runtime = "nodejs";

const batchDraftSchema = z.array(createDraftSchema).min(1).max(20);

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", {
      ip,
      outcome: "denied",
      meta: { route: "POST /api/drafts/batch" },
    });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rate = checkRateLimit(`drafts-batch:${user.id}`, 5, 60_000);
  if (!rate.allowed) {
    logAudit("RATE_LIMIT_HIT", {
      userId: user.id,
      ip,
      outcome: "denied",
      meta: { route: "POST /api/drafts/batch" },
    });
    return NextResponse.json({ error: "Too many batch requests. Please wait a minute." }, { status: 429 });
  }

  const parsed = batchDraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || "Provide between 1 and 20 valid video drafts.",
      },
      { status: 400 },
    );
  }

  const pageRecordIds = [...new Set(parsed.data.map((item) => item.pageRecordId))];
  const pages = await prisma.facebookPage.findMany({
    where: { id: { in: pageRecordIds }, userId: user.id },
    select: { id: true, pageId: true, name: true },
  });
  const pagesById = new Map(pages.map((page) => [page.id, page]));
  if (pagesById.size !== pageRecordIds.length) {
    return NextResponse.json(
      { error: "One or more selected Facebook Pages do not belong to this account." },
      { status: 403 },
    );
  }

  const drafts = await prisma.$transaction(
    parsed.data.map((item) => {
      const page = pagesById.get(item.pageRecordId);
      if (!page) throw new Error("Validated Page was not found.");
      return prisma.publishJob.create({
        data: {
          userId: user.id,
          pageRecordId: page.id,
          title: item.title,
          caption: item.caption,
          format: item.format,
          mediaUrl: item.mediaUrl ?? null,
          watermarkText: item.watermarkText ?? null,
          scheduledAt: item.scheduledAt ? new Date(item.scheduledAt) : null,
          status: "DRAFT",
          metaPostId: null,
          publishedAt: null,
        },
        include: { page: { select: { id: true, pageId: true, name: true } } },
      });
    }),
  );

  logAudit("DRAFT_BATCH_CREATE", {
    userId: user.id,
    ip,
    outcome: "ok",
    meta: { count: drafts.length, pageCount: pageRecordIds.length },
  });

  return NextResponse.json(
    {
      status: "drafts_created",
      count: drafts.length,
      drafts,
      note: "Each item is a separate draft and must be reviewed and explicitly published on its own.",
    },
    { status: 201 },
  );
}
