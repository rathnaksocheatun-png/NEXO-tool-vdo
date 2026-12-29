import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { logAudit } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/** Meta webhook subscription verification handshake. */
export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN;

  if (
    mode !== "subscribe" ||
    !expected ||
    !token ||
    !challenge ||
    !safeEqual(token, expected)
  ) {
    logAudit("META_WEBHOOK_VERIFY", {
      ip: getClientIp(request),
      outcome: "denied",
      meta: { reason: "verification_failed" },
    });
    return new NextResponse("Forbidden", { status: 403 });
  }

  logAudit("META_WEBHOOK_VERIFY", {
    ip: getClientIp(request),
    outcome: "ok",
  });
  return new NextResponse(challenge, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Receives Meta webhook events and verifies their X-Hub-Signature-256 HMAC. */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`meta-webhook:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  }

  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (declaredLength > 1_000_000) {
    return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > 1_000_000) {
    return NextResponse.json({ error: "Payload too large." }, { status: 413 });
  }

  const signature = request.headers.get("x-hub-signature-256") || "";
  const match = /^sha256=([a-f0-9]{64})$/i.exec(signature);
  if (!match) {
    logAudit("META_WEBHOOK_EVENT", { ip, outcome: "denied", meta: { reason: "missing_signature" } });
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  if (!safeEqual(match[1].toLowerCase(), expected)) {
    logAudit("META_WEBHOOK_EVENT", { ip, outcome: "denied", meta: { reason: "signature_mismatch" } });
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const body = payload as { object?: unknown; entry?: unknown[] };
  const entryCount = Array.isArray(body.entry) ? body.entry.length : 0;
  logAudit("META_WEBHOOK_EVENT", {
    ip,
    outcome: "ok",
    meta: {
      object: typeof body.object === "string" ? body.object.slice(0, 40) : null,
      entryCount,
    },
  });

  // Acknowledge only authenticated events. Event-specific processing can be
  // added when the corresponding Page webhook fields are selected in Meta.
  return NextResponse.json({ received: true });
}
