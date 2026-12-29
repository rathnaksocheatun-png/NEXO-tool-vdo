import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session-token";

export {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  SESSION_ROTATE_AFTER_SECONDS,
  createSessionToken,
  verifySessionToken,
  shouldRotateSession,
  sessionCookieOptions,
  isSessionConfigured,
} from "@/lib/session-token";
export type { SessionPayload } from "@/lib/session-token";

export type AuthenticatedUser = {
  id: string;
  metaUserId: string | null;
  name: string | null;
  email: string | null;
  createdAt: Date;
};

/**
 * Verifies the encrypted HTTP-only session cookie and confirms the user still exists in PostgreSQL.
 * Returns null if unauthenticated, expired, tampered, or deleted.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = verifySessionToken(raw);
  if (!payload) return null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.uid },
      select: { id: true, metaUserId: true, name: true, email: true, createdAt: true },
    });
    return user;
  } catch {
    return null;
  }
}

