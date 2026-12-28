import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { encryptMetaToken } from "@/lib/token-crypto";

export const runtime = "nodejs";

type MetaProfile = { id: string; name?: string; email?: string };
type MetaPage = { id: string; name: string; access_token: string };

async function graph<T>(url: URL): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const body = await response.json();
  if (!response.ok || body.error) {
    throw new Error(body.error?.message || "Meta Graph API request failed");
  }
  return body as T;
}

export async function GET(request: NextRequest) {
  const base = process.env.APP_URL || request.nextUrl.origin;
  const redirect = (status: string, detail?: string) => {
    const url = new URL("/", base);
    url.searchParams.set("facebook", status);
    if (detail) url.searchParams.set("reason", detail.slice(0, 180));
    const response = NextResponse.redirect(url);
    response.cookies.delete("nexo_meta_oauth_state");
    return response;
  };

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get("nexo_meta_oauth_state")?.value;
  if (!state || !expectedState || state !== expectedState) return redirect("error", "OAuth state validation failed");
  if (request.nextUrl.searchParams.has("error")) return redirect("cancelled");
  if (!code) return redirect("error", "Meta did not return an authorization code");

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  const redirectUri = process.env.META_REDIRECT_URI;
  if (!appId || !appSecret || !redirectUri || !process.env.META_TOKEN_ENCRYPTION_KEY) {
    return redirect("error", "Server OAuth or token-encryption settings are incomplete");
  }

  try {
    const tokenUrl = new URL("https://graph.facebook.com/v23.0/oauth/access_token");
    tokenUrl.search = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    }).toString();
    const token = await graph<{ access_token: string }>(tokenUrl);

    const profileUrl = new URL("https://graph.facebook.com/v23.0/me");
    profileUrl.search = new URLSearchParams({
      fields: "id,name,email",
      access_token: token.access_token,
    }).toString();
    const profile = await graph<MetaProfile>(profileUrl);

    const pagesUrl = new URL("https://graph.facebook.com/v23.0/me/accounts");
    pagesUrl.search = new URLSearchParams({
      fields: "id,name,access_token",
      limit: "100",
      access_token: token.access_token,
    }).toString();
    const pages = await graph<{ data: MetaPage[] }>(pagesUrl);

    const user = await prisma.user.upsert({
      where: { metaUserId: profile.id },
      create: { metaUserId: profile.id, email: profile.email || null, name: profile.name || "Facebook user" },
      update: { email: profile.email || undefined, name: profile.name || undefined },
    });

    for (const page of pages.data || []) {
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
          userId: user.id,
          name: page.name || "Facebook Page",
          accessTokenEnc: encryptMetaToken(page.access_token),
        },
      });
    }

    return redirect("connected");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Facebook connection failed";
    return redirect("error", message);
  }
}
