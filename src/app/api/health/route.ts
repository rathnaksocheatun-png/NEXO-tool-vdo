import { NextResponse } from "next/server";
import { isAiProviderConfigured } from "@/lib/ai";
import { getMetaGraphApiVersion, isMetaOAuthConfigured } from "@/lib/meta";
import { getPublishingCapabilities } from "@/lib/publishing";
import { isSessionConfigured } from "@/lib/session";
import { getStorageStatus } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET() {
  const storage = getStorageStatus();
  // Personal-use publishing is available to app-role users without an App Review gate.
  // This reports configuration readiness; the publish route still checks the user, Page token, and media ownership.
  const publishingEnabled = isMetaOAuthConfigured() && storage.configured;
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
      ? "Text, photo, and video publishing are configured for authenticated app-role users. Each Page still needs a valid token and publishing permissions."
      : "Publishing setup needs Meta OAuth and private object storage. App Review is only needed for users outside the app roles.",
  });
}
