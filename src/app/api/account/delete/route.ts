import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  getAuthenticatedUser,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "@/lib/session";
import { deleteAccountSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!verifySameOrigin(request)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "POST /api/account/delete" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = checkRateLimit(`account-delete:${user.id}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const parsed = deleteAccountSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Type "DELETE MY NEXO ACCOUNT" exactly to confirm permanent deletion.' },
      { status: 400 },
    );
  }

  await prisma.$transaction([
    prisma.aiSuggestion.deleteMany({ where: { userId: user.id } }),
    prisma.analyticsSnapshot.deleteMany({ where: { userId: user.id } }),
    prisma.publishJob.deleteMany({ where: { userId: user.id } }),
    prisma.facebookPage.deleteMany({ where: { userId: user.id } }),
    prisma.user.delete({ where: { id: user.id } }),
  ]);

  logAudit("ACCOUNT_DELETE", { userId: user.id, ip, outcome: "ok" });

  const response = NextResponse.json({
    ok: true,
    message: "Your NEXO account, connected Facebook Pages, encrypted tokens, drafts, analytics snapshots, and AI suggestion history have been permanently deleted.",
  });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    ...sessionCookieOptions(0),
    maxAge: 0,
  });
  return response;
}

