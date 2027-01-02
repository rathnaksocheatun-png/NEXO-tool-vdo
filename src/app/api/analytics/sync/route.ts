"import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/csrf";
import { decryptMetaToken } from "@/lib/token-crypto";
import { getMetaGraphBaseUrl, redactMetaError } from "@/lib/meta";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";

export const runtime = "nodejs";

type MetricValue = { value?: unknown; end_time?: string };
type InsightMetric = { name?: string; values?: MetricValue[] };
type InsightsResponse = {
  data?: InsightMetric[];
  error?: { message?: string; code?: number; error_subcode?: number };
};

function toMetricNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value));
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Math.max(0, Math.round(Number(value)));
  }
  return null;
}

function dateKey(value: string | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const limit = checkRateLimit("analytics-sync:" + user.id, 3, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many Insights sync requests. Please wait a minute." }, { status: 429 });
  }

  const body = await request.json().catch(() => null) as { pageRecordId?: unknown; days?: unknown } | null;
  const pageRecordId = typeof body?.pageRecordId === "string" ? body.pageRecordId.trim() : "";
  const days = typeof body?.days === "number" && Number.isInteger(body.days) ? body.days : 30;
  if (!pageRecordId) return NextResponse.json({ error: "Choose a connected Facebook Page." }, { status: 400 });
  if (days < 7 || days > 90) return NextResponse.json({ error: "Choose a date range from 7 to 90 days." }, { status: 400 });

  const page = await prisma.facebookPage.findFirst({
    where: { id: pageRecordId, userId: user.id },
    select: { id: true, pageId: true, name: true, accessTokenEnc: true },
  });
  if (!page) return NextResponse.json({ error: "Connected Facebook Page not found." }, { status: 404 });
  if (!page.accessTokenEnc) return NextResponse.json({ error: "Reconnect this Facebook Page before syncing Insights." }, { status: 409 });

  try {
    const accessToken = decryptMetaToken(page.accessTokenEnc);
    const now = new Date();
    const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const since = new Date(until.getTime() - days * 24 * 60 * 60 * 1000);
    const url = new URL(getMetaGraphBaseUrl() + "/" + encodeURIComponent(page.pageId) + "/insights");
    url.search = new URLSearchParams({
      metric: "page_media_view,page_total_media_view_unique,page_post_engagements",
      period: "day",
      since: String(Math.floor(since.getTime() / 1000)),
      until: String(Math.floor(until.getTime() / 1000)),
      access_token: accessToken,
    }).toString();

    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
    const result = (await response.json().catch(() => ({}))) as InsightsResponse;
    if (!response.ok || result.error) {
      const safe = redactMetaError(result.error?.message || "Meta did not return Page Insights.");
      const permissionMessage = "Meta Insights could not be read. Check that your Meta Login configuration grants read_insights, that this Page grants the ANALYZE task, and that the Page has at least 100 likes.";
      return NextResponse.json({
        error: result.error?.code === 190
          ? "The Facebook Page token has expired. Reconnect Facebook, then try again."
          : permissionMessage + " Meta response: " + safe,
      }, { status: result.error?.code === 190 ? 401 : 403 });
    }

    const valuesByDate = new Map<string, { views: number | null; uniqueViewers: number | null; engagements: number | null }>();
    const metricFields: Record<string, "views" | "uniqueViewers" | "engagements"> = {
      page_media_view: "views",
      page_total_media_view_unique: "uniqueViewers",
      page_post_engagements: "engagements",
    };

    for (const metric of result.data || []) {
      const field = metric.name ? metricFields[metric.name] : undefined;
      if (!field || !Array.isArray(metric.values)) continue;
      for (const point of metric.values) {
        const key = dateKey(point.end_time);
        if (!key) continue;
        const row = valuesByDate.get(key) || { views: null, uniqueViewers: null, engagements: null };
        row[field] = toMetricNumber(point.value);
        valuesByDate.set(key, row);
      }
    }

    if (valuesByDate.size === 0) {
      return NextResponse.json({
        status: "no_data",
        pageName: page.name,
        synced: 0,
        message: "Meta returned no daily Insights for this Page yet. Insights may be unavailable for Pages below Meta's 100-like threshold.",
      });
    }

    let synced = 0;
    for (const [key, values] of valuesByDate) {
      const date = new Date(key + "T00:00:00.000Z");
      await prisma.analyticsSnapshot.upsert({
        where: { pageId_date: { pageId: page.pageId, date } },
        create: {
          userId: user.id,
          pageId: page.pageId,
          date,
          views: values.views,
          reach: values.uniqueViewers,
          engagements: values.engagements,
        },
        update: {
          views: values.views,
          reach: values.uniqueViewers,
          engagements: values.engagements,
        },
      });
      synced += 1;
    }

    return NextResponse.json({
      status: "ok",
      pageName: page.name,
      synced,
      days,
      message: "Synced " + synced + " daily Insights record(s) for " + page.name + ".",
      note: "Meta refreshes most Page Insights metrics about once every 24 hours. Unique viewers are Meta's current media-view replacement for legacy reach metrics.",
    });
  } catch (error) {
    const message = error instanceof Error ? redactMetaError(error.message) : "Could not sync Page Insights.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
