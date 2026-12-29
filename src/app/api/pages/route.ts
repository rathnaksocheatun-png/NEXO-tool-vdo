import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/session";

export const runtime = "nodejs";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const pages = await prisma.facebookPage.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      pageId: true,
      name: true,
      tokenExpiresAt: true,
      accessTokenEnc: true,
      createdAt: true,
      _count: { select: { jobs: true } },
    },
  });

  // Never return encrypted or plaintext tokens to the browser
  const safePages = pages.map((page) => ({
    id: page.id,
    pageId: page.pageId,
    name: page.name,
    hasToken: Boolean(page.accessTokenEnc),
    tokenExpiresAt: page.tokenExpiresAt,
    createdAt: page.createdAt,
    draftCount: page._count.jobs,
  }));

  return NextResponse.json({
    pages: safePages,
    status: safePages.length === 0 ? "no_pages" : "connected",
  });
}

