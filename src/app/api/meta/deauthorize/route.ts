import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifyMetaSignedRequest } from "@/lib/meta";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Meta Deauthorize Callback.
 * A valid signed_request confirms that a Meta user removed the app.
 * Revoke stored Page access tokens while preserving NEXO drafts and account data.
 * Full account/data removal is handled separately by /api/meta/data-deletion.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`meta-deauthorize:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    return NextResponse.json({ error: "Meta app secret is not configured." }, { status: 503 });
  }

  let signedRequest: string | null = null;
  const contentType = request.headers.get("content-type") || "";
  if (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  ) {
    const form = await request.formData().catch(() => null);
    const value = form?.get("signed_request");
    signedRequest = typeof value === "string" ? value : null;
  } else {
    const body = (await request.json().catch(() => null)) as
      | { signed_request?: unknown }
      | null;
    signedRequest =
      typeof body?.signed_request === "string" ? body.signed_request : null;
  }

  const payload = signedRequest
    ? verifyMetaSignedRequest(signedRequest, appSecret)
    : null;
  if (!payload || !payload.user_id) {
    logAudit("META_DEAUTHORIZE_CALLBACK", {
      ip,
      outcome: "denied",
      meta: { reason: "invalid_signed_request" },
    });
    return NextResponse.json({ error: "Invalid signed_request." }, { status: 400 });
  }

  const metaUserId = String(payload.user_id);
  const user = await prisma.user.findUnique({
    where: { metaUserId },
    select: { id: true },
  });

  let revokedPageCount = 0;
  if (user) {
    const result = await prisma.facebookPage.updateMany({
      where: { userId: user.id },
      data: { accessTokenEnc: null, tokenExpiresAt: null },
    });
    revokedPageCount = result.count;
  }

  logAudit("META_DEAUTHORIZE_CALLBACK", {
    userId: user?.id ?? null,
    ip,
    outcome: "ok",
    meta: { userFound: Boolean(user), revokedPageCount },
  });

  return NextResponse.json({ success: true });
}
