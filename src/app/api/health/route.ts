import { NextResponse } from "next/server";
import { isAiProviderConfigured } from "@/lib/ai";
import { getMetaGraphApiVersion, isMetaOAuthConfigured, isMetaPublishingEnabled } from "@/lib/meta";
import { getPublishingCapabilities } from "@/lib/publishing";
import { isSessionConfigured } from "@/lib/session";
import { getStorageStatus } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET() {
  const publishingEnabled = isMetaPublishingEnabled();
  const storage = getStorageStatus();
  const aiProviderConfigured = isAiProviderConfigured();

  return NextResponse.json({
    ok: true,
    app: "NEXO",
    databaseConfigured: Boolean(process.env.DATABASE_URL),
    metaConfigured: isMetaOAuthConfigured(),
    metaGraphApiVersion: getMetaGraphApiVersion(),
    sessionConfigured: isSessionConfigured(),
    aiProviderConfigured,
    aiMode: aiProviderConfigured ? "provider" : "local-template",
    storageConfigured: storage.configured,
    watermarkWorkerConfigured: storage.watermarkWorkerConfigured,
    publishingEnabled,
    publishingCapabilities: getPublishingCapabilities(publishingEnabled),
    notice: publishingEnabled
      ? "Publishing flag is enabled. Individual formats still depend on Meta permissions and storage configuration."
      : "Publishing remains disabled until Meta OAuth, permissions, App Review, and storage are verified.",
  });
}
