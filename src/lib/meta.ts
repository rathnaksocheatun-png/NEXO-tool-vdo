import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_GRAPH_API_VERSION = "v27.0";

export function getMetaGraphApiVersion(): string {
  const configured = process.env.META_GRAPH_API_VERSION?.trim();
  if (configured && /^v\d+\.\d+$/.test(configured)) {
    return configured;
  }
  return DEFAULT_GRAPH_API_VERSION;
}

export function getMetaGraphBaseUrl(): string {
  return `https://graph.facebook.com/${getMetaGraphApiVersion()}`;
}

export function getMetaOAuthDialogUrl(): string {
  return `https://www.facebook.com/${getMetaGraphApiVersion()}/dialog/oauth`;
}

export const REQUIRED_META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "read_insights",
] as const;

export function isMetaOAuthConfigured(): boolean {
  return Boolean(
    process.env.META_APP_ID &&
      process.env.META_APP_SECRET &&
      process.env.META_REDIRECT_URI &&
      process.env.META_TOKEN_ENCRYPTION_KEY,
  );
}

export function isMetaPublishingEnabled(): boolean {
  return process.env.META_PUBLISHING_ENABLED === "true" && isMetaOAuthConfigured();
}

export function verifyOAuthState(received: string | null, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || a.length < 32) return false;
  return timingSafeEqual(a, b);
}

export type MetaSignedRequestPayload = {
  user_id?: string;
  algorithm?: string;
  issued_at?: number;
  [key: string]: unknown;
};

/**
 * Verifies a Meta `signed_request` (used by Data Deletion & Deauthorize callbacks).
 * Returns the parsed JSON payload if valid, or null if invalid/tampered.
 */
export function verifyMetaSignedRequest(
  signedRequest: string,
  appSecret: string,
): MetaSignedRequestPayload | null {
  if (!signedRequest || !appSecret) return null;
  const parts = signedRequest.split(".");
  if (parts.length !== 2) return null;
  const [encodedSig, encodedPayload] = parts;
  if (!encodedSig || !encodedPayload) return null;

  try {
    const receivedSig = Buffer.from(encodedSig, "base64url");
    const expectedSig = createHmac("sha256", appSecret).update(encodedPayload).digest();
    if (receivedSig.length !== expectedSig.length || !timingSafeEqual(receivedSig, expectedSig)) {
      return null;
    }

    const payloadText = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const payload = JSON.parse(payloadText) as MetaSignedRequestPayload;
    if (payload.algorithm && payload.algorithm.toUpperCase() !== "HMAC-SHA256") {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function redactMetaError(message: string): string {
  // Never leak tokens, OAuth codes, or app secrets in error strings
  return message
    .replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED]")
    .replace(/client_secret=[^&\s"']+/gi, "client_secret=[REDACTED]")
    .replace(/code=[^&\s"']+/gi, "code=[REDACTED]")
    .slice(0, 240);
}

