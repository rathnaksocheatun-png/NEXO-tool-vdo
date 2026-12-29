import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { getClientIp } from "@/lib/rate-limit";
import {
  getAuthenticatedUser,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/session";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "/api/auth/logout" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  logAudit("AUTH_LOGOUT", { userId: user?.id ?? null, ip, outcome: "ok" });

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    ...sessionCookieOptions(0),
    maxAge: 0,
  });
  return response;
}

