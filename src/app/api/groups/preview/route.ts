import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/csrf";
import { getAuthenticatedUser } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const body = await request.json().catch(() => null) as { url?: unknown } | null;
  if (typeof body?.url !== "string") return NextResponse.json({ error: "Enter a Facebook Group URL." }, { status: 400 });
  let url: URL;
  try {
    url = new URL(body.url);
    if (url.protocol !== "https:" || !/(^|\\.)facebook\\.com$/i.test(url.hostname) || !url.pathname.startsWith("/groups/")) throw new Error("Invalid Facebook Group URL.");
  } catch {
    return NextResponse.json({ error: "Use a valid https://www.facebook.com/groups/... link." }, { status: 400 });
  }
  try {
    const response = await fetch(url.toString(), {
      headers: { "user-agent": "Mozilla/5.0 (compatible; NEXOGroupNamePreview/1.0)", accept: "text/html" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok || response.status >= 300) throw new Error("Facebook did not expose public Group metadata.");
    const html = (await response.text()).slice(0, 500_000);
    const candidates = [
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i)?.[1],
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1],
      html.match(/<title[^>]*>([^<]+)<\\/title>/i)?.[1],
    ];
    const raw = candidates.find(Boolean);
    if (!raw) throw new Error("Facebook did not provide a public Group name.");
    const name = raw.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\\s*\\|\\s*Facebook.*$/i, "").trim().slice(0, 120);
    if (!name) throw new Error("Facebook did not provide a public Group name.");
    return NextResponse.json({ name });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read public Group metadata. Enter the name manually." }, { status: 422 });
  }
}
