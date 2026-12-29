import { NextRequest, NextResponse } from "next/server";
import { generateContentSuggestion } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";
import { aiSuggestSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!verifySameOrigin(req)) {
    logAudit("CSRF_REJECTED", { ip, outcome: "denied", meta: { route: "/api/phase5/ai-suggest" } });
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const rl = checkRateLimit(`ai-suggest:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    logAudit("RATE_LIMIT_HIT", { ip, outcome: "denied", meta: { route: "/api/phase5/ai-suggest" } });
    return NextResponse.json({ error: "Too many AI draft requests. Please wait a minute." }, { status: 429 });
  }

  const parsed = aiSuggestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Provide a valid topic (3–300 chars), format, and language." },
      { status: 400 },
    );
  }

  const user = await getAuthenticatedUser();

  try {
    const suggestion = await generateContentSuggestion(parsed.data);

    // Persist suggestion history only for authenticated users
    if (user) {
      await prisma.aiSuggestion
        .create({
          data: {
            userId: user.id,
            prompt: `${parsed.data.format}/${parsed.data.language}: ${parsed.data.topic}`.slice(0, 500),
            result: suggestion.result,
          },
        })
        .catch(() => {
          // Non-fatal if history insert fails
        });
    }

    logAudit("AI_SUGGEST", {
      userId: user?.id ?? null,
      ip,
      outcome: "ok",
      meta: { mode: suggestion.mode, format: parsed.data.format, language: parsed.data.language },
    });

    return NextResponse.json(suggestion);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not generate suggestion.";
    logAudit("AI_SUGGEST", {
      userId: user?.id ?? null,
      ip,
      outcome: "error",
      meta: { reason: message.slice(0, 120) },
    });
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
