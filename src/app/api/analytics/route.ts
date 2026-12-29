import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/session";

export const runtime = "nodejs";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const pages = await prisma.facebookPage.findMany({
    where: { userId: user.id },
    select: { pageId: true, name: true },
  });
  const ownedPageIds = pages.map((p) => p.pageId);

  if (ownedPageIds.length === 0) {
    return NextResponse.json({
      status: "no_pages",
      snapshots: [],
      note: "Connect a Facebook Page to view analytics once Insights permissions are verified.",
    });
  }

  const snapshots = await prisma.analyticsSnapshot.findMany({
    where: {
      userId: user.id,
      pageId: { in: ownedPageIds },
    },
    orderBy: { date: "desc" },
    take: 90,
  });

  if (snapshots.length === 0) {
    return NextResponse.json({
      status: "no_data",
      snapshots: [],
      note: "No analytics snapshots recorded yet. Automated Meta Insights ingestion requires read_insights / pages_read_engagement approval (and note Meta's 2026 move from reach/impressions to media views/viewers).",
    });
  }

  return NextResponse.json({
    status: "ok",
    snapshots,
  });
}

