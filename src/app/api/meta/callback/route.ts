import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import {
  getMetaGraphBaseUrl,
  isMetaOAuthConfigured,
  redactMetaError,
  verifyOAuthState,
} from "@/lib/meta";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/session";
import { encryptMetaToken } from "@/lib/token-crypto";

export const runtime = "nodejs";

type MetaProfile = { id: string; name?: string; email?: string };
type MetaPage = { id: string; name: string; access_token?: string };
type MetaPagesResponse = { data?: MetaPage[]; paging?: { next?: string } };
type MetaTokenResponse = { access_token: string; expires_in?: number };

async function graph<T>(url: URL): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!response.ok || body.error) {
    throw new Error(redactMetaError(body.error?.message || "Meta Graph API request failed"));
  }
  return body as T;
}

async function fetchAllPages(initialUrl: URL): Promise<{ pages: MetaPage[]; truncated: boolean }> {
  const collected: MetaPage[] = [];
  let nextUrl: URL | null = initialUrl;
  let pageFetches = 0;
  const maxFetches = 5;

  while (nextUrl && pageFetches < maxFetches) {
    const result: MetaPagesResponse = await graph<MetaPagesResponse>(nextUrl);
    if (Array.isArray(result.data)) {
      collected.push(...result.data);
    }
    pageFetches += 1;
    if (result.paging?.next) {
      try {
        const candidate: URL = new URL(result.paging.next);
        nextUrl = candidate.hostname === "graph.facebook.com" ? candidate : null;
      } catch {
        nextUrl = null;
      }
    } else {
      nextUrl = null;
    }
  }

  return { pages: collected, truncated: Boolean(nextUrl) };
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const base = process.env.APP_URL || request.nextUrl.origin;

  const redirect = (path: string, params: Record<string, string>) => {
    const url = new URL(path, base);
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v.slice(0, 180));
    }
    const response = NextResponse.redirect(url);
    response.cookies.delete({ name: "nexo_meta_oauth_state", path: "/api/meta/callback" });
    return response;
  };

  const rl = checkRateLimit(`oauth-callback:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    logAudit("RATE_LIMIT_HIT", { ip, outcome: "denied", meta: { route: "/api/meta/callback" } });
    return redirect("/", { facebook: "error", reason: "Too many OAuth attempts. Please wait a minute." });
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get("nexo_meta_oauth_state")?.value;

  if (!verifyOAuthState(state, expectedState)) {
    logAudit("OAUTH_CALLBACK_ERR", { ip, outcome: "denied", meta: { reason: "invalid_state" } });
    return redirect("/", { facebook: "error", reason: "OAuth state validation failed. Please try again." });
  }

  if (request.nextUrl.searchParams.has("error")) {
    const errorCode = request.nextUrl.searchParams.get("error_reason") || "cancelled";
    logAudit("OAUTH_CALLBACK_ERR", { ip, outcome: "denied", meta: { reason: errorCode } });
    return redirect("/", { facebook: "cancelled" });
  }

  if (!code) {
    logAudit("OAUTH_CALLBACK_ERR", { ip, outcome: "error", meta: { reason: "missing_code" } });
    return redirect("/", { facebook: "error", reason: "Meta did not return an authorization code." });
  }

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const redirectUri = process.env.META_REDIRECT_URI;
  if (!isMetaOAuthConfigured() || !appId || !appSecret || !redirectUri) {
    logAudit("OAUTH_CALLBACK_ERR", { ip, outcome: "error", meta: { reason: "incomplete_config" } });
    return redirect("/", { facebook: "error", reason: "Server OAuth or token-encryption settings are incomplete." });
  }

  const graphBase = getMetaGraphBaseUrl();

  try {
    // 1. Exchange authorization code for short-lived User access token
    const tokenUrl = new URL(`${graphBase}/oauth/access_token`);
    tokenUrl.search = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    }).toString();
    const shortLived = await graph<MetaTokenResponse>(tokenUrl);

    // 2. Attempt exchange for a long-lived User access token (so returned Page tokens don't expire)
    let userAccessToken = shortLived.access_token;
    let tokenMode: "long-lived" | "short-lived" = "short-lived";
    try {
      const longLivedUrl = new URL(`${graphBase}/oauth/access_token`);
      longLivedUrl.search = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: shortLived.access_token,
      }).toString();
      const longLived = await graph<MetaTokenResponse>(longLivedUrl);
      if (longLived.access_token) {
        userAccessToken = longLived.access_token;
        tokenMode = "long-lived";
      }
    } catch {
      // Fallback safely to short-lived token if Meta rejects the exchange
      tokenMode = "short-lived";
    }

    // 3. Fetch basic Meta profile identity
    const profileUrl = new URL(`${graphBase}/me`);
    profileUrl.search = new URLSearchParams({
      fields: "id,name,email",
      access_token: userAccessToken,
    }).toString();
    const profile = await graph<MetaProfile>(profileUrl);

    // 4. Upsert authenticated user record
    const user = await prisma.user.upsert({
      where: { metaUserId: profile.id },
      create: {
        metaUserId: profile.id,
        email: profile.email || null,
        name: profile.name || "Facebook user",
      },
      update: {
        email: profile.email || undefined,
        name: profile.name || undefined,
      },
    });

    // 5. Fetch Pages authorized for this user (handle zero Pages or partial failures cleanly)
    let savedPages = 0;
    let pagesWarning: string | undefined;
    try {
      const pagesUrl = new URL(`${graphBase}/me/accounts`);
      pagesUrl.search = new URLSearchParams({
        fields: "id,name,access_token",
        limit: "100",
        access_token: userAccessToken,
      }).toString();
      const { pages, truncated } = await fetchAllPages(pagesUrl);

      for (const page of pages) {
        if (!page.id || !page.access_token) continue;
        await prisma.facebookPage.upsert({
          where: { userId_pageId: { userId: user.id, pageId: page.id } },
          create: {
            userId: user.id,
            pageId: page.id,
            name: page.name || "Facebook Page",
            accessTokenEnc: encryptMetaToken(page.access_token),
          },
          update: {
            name: page.name || "Facebook Page",
            accessTokenEnc: encryptMetaToken(page.access_token),
          },
        });
        savedPages += 1;
      }

      if (savedPages === 0) {
        pagesWarning = "no_pages";
      } else if (truncated) {
        pagesWarning = "partial_pages";
      }
    } catch {
      pagesWarning = "pages_fetch_failed";
    }

    // 6. Issue encrypted HTTP-only session cookie
    const { token: sessionToken } = createSessionToken(user);
    logAudit("AUTH_LOGIN", {
      userId: user.id,
      ip,
      outcome: "ok",
      meta: { tokenMode, savedPages, pagesWarning: pagesWarning ?? null },
    });

    const targetUrl = new URL("/dashboard", base);
    targetUrl.searchParams.set("facebook", "connected");
    targetUrl.searchParams.set("pages", String(savedPages));
    if (pagesWarning) targetUrl.searchParams.set("warning", pagesWarning);

    const response = NextResponse.redirect(targetUrl);
    response.cookies.delete({ name: "nexo_meta_oauth_state", path: "/api/meta/callback" });
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, sessionCookieOptions());
    return response;
  } catch (error) {
    const message = error instanceof Error ? redactMetaError(error.message) : "Facebook connection failed";
    logAudit("OAUTH_CALLBACK_ERR", { ip, outcome: "error", meta: { reason: message } });
    return redirect("/", { facebook: "error", reason: message });
  }
}
