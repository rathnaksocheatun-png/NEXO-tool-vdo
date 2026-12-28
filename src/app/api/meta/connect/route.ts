import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const appId = process.env.META_APP_ID;
  const redirectUri = process.env.META_REDIRECT_URI;
  if (!appId || !redirectUri) {
    return NextResponse.json({ error: "Meta OAuth is not configured." }, { status: 503 });
  }

  const state = randomBytes(32).toString("hex");
  const target = new URL("https://www.facebook.com/v23.0/dialog/oauth");
  target.searchParams.set("client_id", appId);
  target.searchParams.set("redirect_uri", redirectUri);
  target.searchParams.set("response_type", "code");
  target.searchParams.set("state", state);
  target.searchParams.set("scope", "pages_show_list,pages_read_engagement,pages_manage_posts");

  const response = NextResponse.redirect(target);
  response.cookies.set("nexo_meta_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/meta/callback",
    maxAge: 600,
  });
  return response;
}
