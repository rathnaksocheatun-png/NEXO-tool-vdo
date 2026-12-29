import { NextRequest } from "next/server";

/**
 * Validates that state-changing requests originate from the same site (APP_URL or request host).
 */
export function verifySameOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const allowedHosts = new Set<string>();

  const configuredAppUrl = process.env.APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      allowedHosts.add(new URL(configuredAppUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  allowedHosts.add(request.nextUrl.origin);

  if (origin) {
    return allowedHosts.has(origin);
  }
  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).origin);
    } catch {
      return false;
    }
  }

  // Non-browser requests without Origin/Referer are rejected for cookie-authenticated mutations
  return false;
}

