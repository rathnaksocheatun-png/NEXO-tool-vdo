import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const SESSION_COOKIE_NAME = "nexo_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const SESSION_ROTATE_AFTER_SECONDS = 60 * 60 * 24; // rotate daily

export type SessionPayload = {
  sid: string;
  uid: string;
  metaUserId: string | null;
  name: string | null;
  email: string | null;
  iat: number;
  exp: number;
};

function getSessionKey(): Buffer {
  const dedicated = process.env.SESSION_SECRET?.trim();
  if (dedicated && dedicated.length >= 32) {
    return createHash("sha256").update(`nexo-session:${dedicated}`).digest();
  }
  const master = process.env.META_TOKEN_ENCRYPTION_KEY?.trim();
  if (master) {
    // Domain-separated key derivation so the session key is distinct from the token key
    return createHash("sha256").update(`nexo-session-v1:${master}`).digest();
  }
  throw new Error("SESSION_SECRET or META_TOKEN_ENCRYPTION_KEY must be configured");
}

export function createSessionToken(
  user: { id: string; metaUserId?: string | null; name?: string | null; email?: string | null },
  nowSeconds = Math.floor(Date.now() / 1000),
  ttlSeconds = SESSION_TTL_SECONDS,
): { token: string; payload: SessionPayload } {
  const payload: SessionPayload = {
    sid: randomBytes(16).toString("hex"),
    uid: user.id,
    metaUserId: user.metaUserId ?? null,
    name: user.name ?? null,
    email: user.email ?? null,
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
  };
  const key = getSessionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const token = [iv, tag, ciphertext].map((part) => part.toString("base64url")).join(".");
  return { token, payload };
}

export function verifySessionToken(
  token: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): SessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [ivText, tagText, dataText] = parts;
  if (!ivText || !tagText || !dataText) return null;

  try {
    const key = getSessionKey();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(dataText, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plaintext) as Partial<SessionPayload>;
    if (
      typeof parsed.sid !== "string" ||
      typeof parsed.uid !== "string" ||
      typeof parsed.iat !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= nowSeconds) return null;
    if (parsed.iat > nowSeconds + 60) return null;
    return {
      sid: parsed.sid,
      uid: parsed.uid,
      metaUserId: typeof parsed.metaUserId === "string" ? parsed.metaUserId : null,
      name: typeof parsed.name === "string" ? parsed.name : null,
      email: typeof parsed.email === "string" ? parsed.email : null,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function shouldRotateSession(
  payload: SessionPayload,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  return nowSeconds - payload.iat >= SESSION_ROTATE_AFTER_SECONDS;
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function isSessionConfigured(): boolean {
  const dedicated = process.env.SESSION_SECRET?.trim();
  if (dedicated && dedicated.length >= 32) return true;
  return Boolean(process.env.META_TOKEN_ENCRYPTION_KEY?.trim());
}

