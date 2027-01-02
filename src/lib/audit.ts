export type AuditEventType =
  | "AUTH_LOGIN"
  | "AUTH_LOGOUT"
  | "OAUTH_START"
  | "OAUTH_CALLBACK_OK"
  | "OAUTH_CALLBACK_ERR"
  | "PAGE_DISCONNECT"
  | "DRAFT_CREATE"
  | "DRAFT_UPDATE"
  | "DRAFT_DELETE"
  | "AI_SUGGEST"
  | "PUBLISH_ATTEMPT_BLOCKED"
  | "PUBLISH_SUCCESS"
  | "PUBLISH_FAILED"
  | "ACCOUNT_DELETE"
  | "META_DATA_DELETION_CALLBACK"
  | "META_DEAUTHORIZE_CALLBACK"
  | "META_WEBHOOK_VERIFY"
  | "META_WEBHOOK_EVENT"
  | "RATE_LIMIT_HIT"
  | "CSRF_REJECTED";

const SENSITIVE_KEY_PATTERN = /token|secret|password|authorization|cookie|code|key/i;

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> {
  if (!meta) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      clean[k] = v.slice(0, 200);
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      clean[k] = v;
    } else {
      clean[k] = String(v).slice(0, 120);
    }
  }
  return clean;
}

/**
 * Writes a structured, secret-redacted security audit log entry to stdout.
 */
export function logAudit(
  event: AuditEventType,
  details: {
    userId?: string | null;
    ip?: string | null;
    outcome?: "ok" | "denied" | "error";
    meta?: Record<string, unknown>;
  } = {},
): void {
  const entry = {
    ts: new Date().toISOString(),
    level: "audit",
    event,
    outcome: details.outcome ?? "ok",
    userId: details.userId ?? null,
    ip: details.ip ?? null,
    ...sanitizeMeta(details.meta),
  };
  // Structured JSON log for Railway log ingestion
  console.log(JSON.stringify(entry));
}
