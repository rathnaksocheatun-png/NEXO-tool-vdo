import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { test } from "node:test";
import { decryptMetaToken, encryptMetaToken } from "../src/lib/token-crypto";
import {
  redactMetaError,
  verifyMetaSignedRequest,
  verifyOAuthState,
} from "../src/lib/meta";
import {
  createSessionToken,
  shouldRotateSession,
  verifySessionToken,
} from "../src/lib/session-token";
import {
  buildPublishIdempotencyKey,
  calculateRetryBackoffMs,
  canTransitionPublishStatus,
  getPublishingCapabilities,
} from "../src/lib/publishing";
import { checkRateLimit, resetRateLimitsForTest } from "../src/lib/rate-limit";
import {
  createDraftSchema,
  deleteAccountSchema,
  publishRequestSchema,
  updateDraftSchema,
} from "../src/lib/validation";

// Set ephemeral test-only keys (never real secrets)
process.env.META_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SESSION_SECRET = randomBytes(32).toString("hex");

test("encryptMetaToken and decryptMetaToken roundtrip and reject tampering", () => {
  const sample = "EAAG_test_page_token_12345";
  const encrypted = encryptMetaToken(sample);
  assert.notEqual(encrypted, sample);
  assert.equal(encrypted.split(".").length, 3);
  assert.equal(decryptMetaToken(encrypted), sample);

  // Tamper with ciphertext
  const parts = encrypted.split(".");
  parts[2] = parts[2].slice(0, -1) + (parts[2].endsWith("A") ? "B" : "A");
  assert.throws(() => decryptMetaToken(parts.join(".")));
});

test("session token lifecycle: create, verify, expire, rotate, reject tamper", () => {
  const now = 1_760_000_000;
  const { token, payload } = createSessionToken(
    { id: "user_1", metaUserId: "meta_1", name: "Tester", email: "t@example.com" },
    now,
    3600,
  );
  const verified = verifySessionToken(token, now + 100);
  assert.ok(verified);
  assert.equal(verified.uid, "user_1");
  assert.equal(verified.sid, payload.sid);

  // Expired
  assert.equal(verifySessionToken(token, now + 3601), null);

  // Rotation check
  assert.equal(shouldRotateSession(verified, now + 100), false);
  assert.equal(shouldRotateSession(verified, now + 86_401), true);

  // Tampered
  const parts = token.split(".");
  parts[1] = "AAAA" + parts[1].slice(4);
  assert.equal(verifySessionToken(parts.join("."), now + 10), null);
});

test("verifyOAuthState enforces timing-safe equality and minimum length", () => {
  const valid = randomBytes(32).toString("hex");
  assert.equal(verifyOAuthState(valid, valid), true);
  assert.equal(verifyOAuthState(valid, randomBytes(32).toString("hex")), false);
  assert.equal(verifyOAuthState(null, valid), false);
  assert.equal(verifyOAuthState("short", "short"), false);
});

test("verifyMetaSignedRequest accepts valid HMAC-SHA256 and rejects forged payload", () => {
  const secret = "test_app_secret_only";
  const payload = Buffer.from(
    JSON.stringify({ user_id: "123456789", algorithm: "HMAC-SHA256", issued_at: 1760000000 }),
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  const signedRequest = `${sig}.${payload}`;

  const parsed = verifyMetaSignedRequest(signedRequest, secret);
  assert.ok(parsed);
  assert.equal(parsed.user_id, "123456789");

  assert.equal(verifyMetaSignedRequest(signedRequest, "wrong_secret"), null);
  assert.equal(verifyMetaSignedRequest(`bad.${payload}`, secret), null);
  assert.equal(verifyMetaSignedRequest("malformed", secret), null);
});

test("redactMetaError strips sensitive query parameters", () => {
  const raw = "Graph error https://graph.facebook.com/me?access_token=SECRET123&code=OAUTH999&client_secret=APPSEC";
  const redacted = redactMetaError(raw);
  assert.ok(!redacted.includes("SECRET123"));
  assert.ok(!redacted.includes("OAUTH999"));
  assert.ok(!redacted.includes("APPSEC"));
});

test("publishing state machine, idempotency, retry backoff, and capabilities", () => {
  assert.equal(canTransitionPublishStatus("DRAFT", "SCHEDULED"), true);
  assert.equal(canTransitionPublishStatus("DRAFT", "PUBLISHED"), false);
  assert.equal(canTransitionPublishStatus("PUBLISHING", "PUBLISHED"), true);
  assert.equal(canTransitionPublishStatus("PUBLISHED", "DRAFT"), false);

  const keyA = buildPublishIdempotencyKey({ userId: "u1", draftId: "d1", pageRecordId: "p1" });
  const keyB = buildPublishIdempotencyKey({ userId: "u1", draftId: "d1", pageRecordId: "p1" });
  const keyC = buildPublishIdempotencyKey({ userId: "u2", draftId: "d1", pageRecordId: "p1" });
  assert.equal(keyA, keyB);
  assert.notEqual(keyA, keyC);

  assert.equal(calculateRetryBackoffMs(0), 5_000);
  assert.equal(calculateRetryBackoffMs(1), 10_000);
  assert.equal(calculateRetryBackoffMs(2), 20_000);
  assert.equal(calculateRetryBackoffMs(20), 300_000);

  const disabled = getPublishingCapabilities(false);
  assert.ok(disabled.every((c) => !c.enabled));
});

test("validation schemas reject invalid URLs, missing confirmation, and empty updates", () => {
  assert.equal(
    createDraftSchema.safeParse({
      pageRecordId: "page_1",
      title: "Launch video",
      caption: "Hello world",
      mediaUrl: "javascript:alert(1)",
    }).success,
    false,
  );
  assert.equal(
    createDraftSchema.safeParse({
      pageRecordId: "page_1",
      title: "Launch video",
      caption: "Hello world",
      mediaUrl: "https://cdn.example.com/video.mp4",
      format: "REEL",
    }).success,
    true,
  );
  assert.equal(updateDraftSchema.safeParse({}).success, false);
  assert.equal(deleteAccountSchema.safeParse({ confirm: "yes" }).success, false);
  assert.equal(deleteAccountSchema.safeParse({ confirm: "DELETE MY NEXO ACCOUNT" }).success, true);
  assert.equal(publishRequestSchema.safeParse({ draftId: "d1", confirmDestination: false }).success, false);
});

test("rate limiter enforces threshold and resets after window", () => {
  resetRateLimitsForTest();
  const baseTime = 100_000;
  assert.equal(checkRateLimit("test:ip", 2, 1000, baseTime).allowed, true);
  assert.equal(checkRateLimit("test:ip", 2, 1000, baseTime + 10).allowed, true);
  assert.equal(checkRateLimit("test:ip", 2, 1000, baseTime + 20).allowed, false);
  assert.equal(checkRateLimit("test:ip", 2, 1000, baseTime + 1001).allowed, true);
});

