export type StorageStatus = {
  configured: boolean;
  provider: "s3-compatible" | "none";
  bucket: string | null;
  watermarkWorkerConfigured: boolean;
  note: string;
};

export function getStorageStatus(): StorageStatus {
  const bucket = process.env.S3_BUCKET?.trim() || null;
  const region = process.env.S3_REGION?.trim() || null;
  const accessKey = process.env.S3_ACCESS_KEY_ID?.trim() || null;
  const secretKey = process.env.S3_SECRET_ACCESS_KEY?.trim() || null;
  const configured = Boolean(bucket && region && accessKey && secretKey);
  const watermarkWorkerConfigured = Boolean(configured && process.env.WATERMARK_WORKER_URL?.trim());

  return {
    configured,
    provider: configured ? "s3-compatible" : "none",
    bucket: configured ? bucket : null,
    watermarkWorkerConfigured,
    note: configured
      ? watermarkWorkerConfigured
        ? "Object storage and watermark worker are configured."
        : "Object storage is configured. Watermark transcoding worker (WATERMARK_WORKER_URL) is not configured."
      : "Video upload and watermark processing are safely disabled. Configure S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY (and WATERMARK_WORKER_URL for transcoding) to enable private media storage.",
  };
}

