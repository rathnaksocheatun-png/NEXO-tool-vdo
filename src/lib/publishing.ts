import { createHash } from "node:crypto";

export type PublishStatus = "DRAFT" | "SCHEDULED" | "PUBLISHING" | "PUBLISHED" | "FAILED";

const ALLOWED_TRANSITIONS: Record<PublishStatus, ReadonlyArray<PublishStatus>> = {
  DRAFT: ["DRAFT", "SCHEDULED", "PUBLISHING"],
  SCHEDULED: ["DRAFT", "SCHEDULED", "PUBLISHING"],
  PUBLISHING: ["PUBLISHED", "FAILED"],
  PUBLISHED: [],
  FAILED: ["DRAFT", "SCHEDULED", "PUBLISHING"],
};

export function canTransitionPublishStatus(from: PublishStatus, to: PublishStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Generates a deterministic idempotency key for a publish attempt.
 */
export function buildPublishIdempotencyKey(params: {
  userId: string;
  draftId: string;
  pageRecordId: string;
  scheduledAt?: string | null;
}): string {
  const raw = [
    params.userId,
    params.draftId,
    params.pageRecordId,
    params.scheduledAt ?? "immediate",
  ].join(":");
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/**
 * Exponential backoff delay in milliseconds for retryable publish failures.
 */
export function calculateRetryBackoffMs(attempt: number, baseMs = 5_000, maxMs = 300_000): number {
  const safeAttempt = Math.max(0, Math.min(attempt, 10));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
}

export type PublishingCapabilityStatus = {
  format: "VIDEO" | "REEL" | "STORY";
  enabled: boolean;
  reason: string;
};

export function getPublishingCapabilities(publishingEnabled: boolean): PublishingCapabilityStatus[] {
  if (!publishingEnabled) {
    const reason =
      "Configure Meta OAuth and secure private object storage. Each connected Page must also have a valid publishing token.";
    return [
      { format: "VIDEO", enabled: false, reason },
      { format: "REEL", enabled: false, reason },
      { format: "STORY", enabled: false, reason },
    ];
  }

  return [
    { format: "VIDEO", enabled: true, reason: "Ready when the connected Page token has publishing permission and the uploaded media URL is publicly readable by Meta." },
    { format: "REEL", enabled: true, reason: "Uses Meta's START → hosted upload → FINISH Reel flow. The connected Page token must have publishing permission and Meta must be able to read the uploaded video URL." },
    { format: "STORY", enabled: false, reason: "Not enabled yet: Page Stories use separate photo/video endpoints and require a dedicated verified upload flow." },
  ];
}

