import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { getMetaOAuthDialogUrl, isMetaOAuthConfigured, REQUIRED_META_SCOPES } from "@/lib/meta";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`oauth-connect:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    logAudit("RATE_LIMIT_HIT", { ip, outcome: "denied", meta: { route: "/api/meta/connect" } });
    return NextResponse.json({ error: "Too many connection attempts. Please wait a minute." }, { status: 429 });
  }

  const appId = process.env.META_APP_ID;
  const redirectUri = process.env.META_REDIRECT_URI;
  if (!isMetaOAuthConfigured() || !appId || !redirectUri) {
    return NextResponse.json({ error: "Meta OAuth is not configured on the server." }, { status: 503 });
  }

  const state = randomBytes(32).toString("hex");
  const target = new URL(getMetaOAuthDialogUrl());
  target.searchParams.set("client_id", appId);
  target.searchParams.set("redirect_uri", redirectUri);
  target.searchParams.set("response_type", "code");
  target.searchParams.set("state", state);

  // Facebook Login for Business takes a configuration ID in place of scope.
  const loginConfigId = process.env.META_LOGIN_CONFIG_ID?.trim();
  if (loginConfigId && /^\d+$/.test(loginConfigId)) {
    target.searchParams.set("config_id", loginConfigId);
    target.searchParams.set("override_default_response_type", "true");
  } else {
    if (loginConfigId) {
      console.warn("META_LOGIN_CONFIG_ID is invalid; ignoring");
    }
    target.searchParams.set("scope", REQUIRED_META_SCOPES.join(","));
  }

  logAudit("OAUTH_START", { ip, outcome: "ok" });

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
