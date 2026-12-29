import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { verifyMetaSignedRequest } from "@/lib/meta";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

/**
 * Meta Platform Data Deletion Request Callback.
 * Verifies Meta's HMAC-SHA256 `signed_request`, deletes matching user data,
 * and responds with `{ url, confirmation_code }` per Meta's specification.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`meta-data-deletion:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    return NextResponse.json({ error: "Meta app secret is not configured." }, { status: 503 });
  }

  let signedRequest: string | null = null;
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
    const form = await request.formData().catch(() => null);
    const val = form?.get("signed_request");
    signedRequest = typeof val === "string" ? val : null;
  } else {
    const body = (await request.json().catch(() => null)) as { signed_request?: unknown } | null;
    signedRequest = typeof body?.signed_request === "string" ? body.signed_request : null;
  }

  const payload = signedRequest ? verifyMetaSignedRequest(signedRequest, appSecret) : null;
  if (!payload || !payload.user_id) {
    logAudit("META_DATA_DELETION_CALLBACK", { ip, outcome: "denied", meta: { reason: "invalid_signed_request" } });
    return NextResponse.json({ error: "Invalid signed_request." }, { status: 400 });
  }

  const metaUserId = String(payload.user_id);
  const confirmationCode = createHash("sha256")
    .update(`nexo-del:${metaUserId}:${Date.now()}`)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase();

  const existing = await prisma.user.findUnique({
    where: { metaUserId },
    select: { id: true },
  });

  if (existing) {
    await prisma.$transaction([
      prisma.aiSuggestion.deleteMany({ where: { userId: existing.id } }),
      prisma.analyticsSnapshot.deleteMany({ where: { userId: existing.id } }),
      prisma.publishJob.deleteMany({ where: { userId: existing.id } }),
      prisma.facebookPage.deleteMany({ where: { userId: existing.id } }),
      prisma.user.delete({ where: { id: existing.id } }),
    ]);
  }

  logAudit("META_DATA_DELETION_CALLBACK", {
    userId: existing?.id ?? null,
    ip,
    outcome: "ok",
    meta: { confirmationCode, userFound: Boolean(existing) },
  });

  const base = process.env.APP_URL || request.nextUrl.origin;
  const statusUrl = new URL("/data-deletion", base);
  statusUrl.searchParams.set("code", confirmationCode);

  return NextResponse.json({
    url: statusUrl.toString(),
    confirmation_code: confirmationCode,
  });
}

