import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";
import { getMetaGraphBaseUrl, redactMetaError } from "@/lib/meta";
import { decryptMetaToken } from "@/lib/token-crypto";
import { normalizePageInsights, type PageInsightValue } from "@/lib/analytics";

export const runtime = "nodejs";

type InsightsResponse = { data?: PageInsightValue[]; error?: { message?: string } };

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const pages = await prisma.facebookPage.findMany({
    where: { userId: user.id },
    select: { pageId: true },
  });
  const pageIds = pages.map((page) => page.pageId);

  if (pageIds.length === 0) {
    return NextResponse.json({ status: "no_pages", snapshots: [], note: "Connect a Facebook Page to view analytics." });
  }

  const snapshots = await prisma.analyticsSnapshot.findMany({
    where: { userId: user.id, pageId: { in: pageIds } },
    orderBy: { date: "desc" },
    take: 90,
  });

  return NextResponse.json({
    status: snapshots.length ? "ok" : "no_data",
    snapshots,
    note: snapshots.length ? undefined : "No Insights have been synced yet. Grant Meta's read_insights permission, reconnect Facebook, then sync.",
  });
}

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const rate = checkRateLimit(`analytics-sync:${user.id}`, 3, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many analytics sync requests. Please wait a minute." }, { status: 429 });
  }

  const pages = await prisma.facebookPage.findMany({
    where: { userId: user.id, accessTokenEnc: { not: null } },
    select: { pageId: true, accessTokenEnc: true },
  });
  if (pages.length === 0) {
    return NextResponse.json({
      status: "reconnect_required",
      syncedPages: 0,
      syncedDays: 0,
      note: "Reconnect Facebook to refresh Page access, then grant read_insights.",
    }, { status: 409 });
  }

  const today = new Date();
  const until = today.toISOString().slice(0, 10);
  const sinceDate = new Date(today);
  sinceDate.setUTCDate(sinceDate.getUTCDate() - 29);
  const since = sinceDate.toISOString().slice(0, 10);
  const metrics = [
    "page_media_view",
    "page_total_media_view_unique",
    "page_actions_post_reactions_total",
  ].join(",");

  let syncedPages = 0;
  let syncedDays = 0;
  const failedPages: string[] = [];

  for (const page of pages) {
    if (!page.accessTokenEnc) continue;
    try {
      const token = decryptMetaToken(page.accessTokenEnc);
      const url = new URL(`${getMetaGraphBaseUrl()}/${encodeURIComponent(page.pageId)}/insights`);
      url.search = new URLSearchParams({
        metric: metrics,
        period: "day",
        since,
        until,
      }).toString();

      const response = await fetch(url, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = (await response.json().catch(() => ({}))) as InsightsResponse;
      if (!response.ok || body.error || !Array.isArray(body.data)) {
        throw new Error(redactMetaError(body.error?.message || "Meta Insights request failed"));
      }

      const daily = normalizePageInsights(body.data);
      for (const row of daily) {
        const date = new Date(`${row.date}T00:00:00.000Z`);
        await prisma.analyticsSnapshot.upsert({
          where: { pageId_date: { pageId: page.pageId, date } },
          create: {
            userId: user.id,
            pageId: page.pageId,
            date,
            views: row.views,
            reach: row.reach,
            reactions: row.reactions,
          },
          update: {
            userId: user.id,
            views: row.views,
            reach: row.reach,
            reactions: row.reactions,
          },
        });
        syncedDays += 1;
      }
      syncedPages += 1;
    } catch (error) {
      const message = error instanceof Error ? redactMetaError(error.message) : "Insights unavailable";
      failedPages.push(`${page.pageId}: ${message}`);
    }
  }

  return NextResponse.json({
    status: failedPages.length ? (syncedPages ? "partial" : "failed") : "ok",
    syncedPages,
    syncedDays,
    failedPages,
    note: "Meta Insights requires read_insights, pages_read_engagement, and the ANALYZE Page task. Some Pages may not meet Meta's eligibility threshold.",
  }, { status: syncedPages ? 200 : failedPages.length ? 502 : 200 });
}
