import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAuthenticatedUser } from "@/lib/session";

export const runtime = "nodejs";
const GROUPS_PROMPT = "NEXO_GROUP_LINKS_V1";
type GroupItem = { id: number; name: string; url: string };

function normalizeGroups(value: unknown): GroupItem[] | null {
  if (!Array.isArray(value) || value.length !== 30) return null;
  const result: GroupItem[] = [];
  for (let index = 0; index < 30; index++) {
    const item = value[index] as Partial<GroupItem> | null;
    if (!item || item.id !== index + 1 || typeof item.name !== "string" || typeof item.url !== "string") return null;
    const name = item.name.trim().slice(0, 120);
    const url = item.url.trim();
    if (url) {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== "https:" || !/(^|\\.)facebook\\.com$/i.test(parsed.hostname)) return null;
      } catch { return null; }
    }
    result.push({ id: index + 1, name: name || `Facebook Group ${index + 1}`, url });
  }
  return result;
}

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const record = await prisma.aiSuggestion.findFirst({ where: { userId: user.id, prompt: GROUPS_PROMPT }, orderBy: { createdAt: "desc" } });
  if (!record) return NextResponse.json({ groups: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Facebook Group ${i + 1}`, url: "" })) });
  try {
    const groups = normalizeGroups(JSON.parse(record.result));
    return NextResponse.json({ groups: groups || Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Facebook Group ${i + 1}`, url: "" })) });
  } catch {
    return NextResponse.json({ error: "Saved Group list could not be read." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const ip = getClientIp(request);
  if (!checkRateLimit(`groups-save:${user.id}`, 20, 60_000).allowed) return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  const body = await request.json().catch(() => null) as { groups?: unknown } | null;
  const groups = normalizeGroups(body?.groups);
  if (!groups) return NextResponse.json({ error: "Please provide 30 valid Group entries. Links must be Facebook HTTPS URLs." }, { status: 400 });
  const result = JSON.stringify(groups);
  const existing = await prisma.aiSuggestion.findFirst({ where: { userId: user.id, prompt: GROUPS_PROMPT }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (existing) {
    await prisma.aiSuggestion.update({ where: { id: existing.id }, data: { result } });
  } else {
    await prisma.aiSuggestion.create({ data: { userId: user.id, prompt: GROUPS_PROMPT, result } });
  }
  return NextResponse.json({ success: true, groups, message: "Your 30 Groups are saved to your NEXO account." });
}
