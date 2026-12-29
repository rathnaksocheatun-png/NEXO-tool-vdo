import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
  shouldRotateSession,
  verifySessionToken,
} from "@/lib/session";

export const runtime = "nodejs";

export async function GET() {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = verifySessionToken(raw);
  if (!payload) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.uid },
    select: {
      id: true,
      metaUserId: true,
      name: true,
      email: true,
      createdAt: true,
      _count: { select: { pages: true, jobs: true, snapshots: true } },
    },
  });

  if (!user) {
    const res = NextResponse.json({ authenticated: false, user: null }, { status: 401 });
    res.cookies.delete(SESSION_COOKIE_NAME);
    return res;
  }

  const response = NextResponse.json({
    authenticated: true,
    user: {
      id: user.id,
      metaUserId: user.metaUserId,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
      counts: user._count,
    },
  });

  if (shouldRotateSession(payload)) {
    const { token } = createSessionToken(user);
    response.cookies.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
  }

  return response;
}

