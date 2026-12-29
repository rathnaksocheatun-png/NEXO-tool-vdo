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
      "Disabled until Meta App Review approves pages_manage_posts, storage is configured, and META_PUBLISHING_ENABLED=true is verified.";
    return [
      { format: "VIDEO", enabled: false, reason },
      { format: "REEL", enabled: false, reason },
      { format: "STORY", enabled: false, reason },
    ];
  }

  return [
    { format: "VIDEO", enabled: true, reason: "Requires verified Page access token and object storage URL." },
    { format: "REEL", enabled: false, reason: "Not enabled yet: 3-phase /{page-id}/video_reels worker requires approval and media pipeline verification." },
    { format: "STORY", enabled: false, reason: "Not enabled yet: Page Stories publishing requires verified Meta approval and media pipeline." },
  ];
}

