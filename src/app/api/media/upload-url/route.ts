import { createHash, createHmac, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifySameOrigin } from "@/lib/csrf";
import { getAuthenticatedUser } from "@/lib/session";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_VIDEO_BYTES = 250 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

function awsEncode(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (char) =>
    "%" + char.charCodeAt(0).toString(16).toUpperCase(),
  );
}

function hmac(key: Buffer | string, value: string, encoding?: "hex"): Buffer | string {
  const result = createHmac("sha256", key).update(value).digest();
  return encoding ? result.toString(encoding) : result;
}

function signingKey(secret: string, date: string, region: string) {
  const dateKey = hmac("AWS4" + secret, date) as Buffer;
  const regionKey = hmac(dateKey, region) as Buffer;
  const serviceKey = hmac(regionKey, "s3") as Buffer;
  return hmac(serviceKey, "aws4_request") as Buffer;
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const user = await getAuthenticatedUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  if (!checkRateLimit(`media-upload-url:${user.id}`, 30, 60_000).allowed) {
    return NextResponse.json({ error: "Too many upload requests. Please wait a moment." }, { status: 429 });
  }

  const bucket = process.env.S3_BUCKET?.trim();
  const region = process.env.S3_REGION?.trim();
  const accessKey = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const endpointValue = process.env.S3_ENDPOINT?.trim();

  if (!bucket || !region || !accessKey || !secretKey || !endpointValue) {
    return NextResponse.json({
      error: "Media storage is not configured yet. Configure the S3 bucket and credentials in Railway.",
    }, { status: 503 });
  }

  let body: { fileName?: string; contentType?: string; sizeBytes?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  const contentType = body.contentType || "";
  const extension = MIME_EXTENSIONS[contentType];
  const sizeBytes = Number(body.sizeBytes);
  const isImage = contentType.startsWith("image/");
  const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (!extension || (!isImage && !contentType.startsWith("video/"))) {
    return NextResponse.json({ error: "Choose a supported image or video file." }, { status: 400 });
  }
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
    return NextResponse.json({ error: isImage ? "Images must be 15 MB or smaller." : "Videos must be 250 MB or smaller." }, { status: 400 });
  }

  const endpoint = new URL(endpointValue);
  if (endpoint.protocol !== "https:") {
    return NextResponse.json({ error: "S3_ENDPOINT must use HTTPS." }, { status: 500 });
  }
  const urlStyle = process.env.S3_URL_STYLE?.trim() || "path";
  if (urlStyle !== "path" && urlStyle !== "virtual-host") {
    return NextResponse.json({ error: "S3_URL_STYLE must be path or virtual-host." }, { status: 500 });
  }
  const storageOrigin = urlStyle === "virtual-host"
    ? `${endpoint.protocol}//${bucket}.${endpoint.host}`
    : endpoint.origin;

  const key = `users/${user.id}/${randomUUID()}.${extension}`;
  const now = new Date();
  const amzDate = now.toISOString().slice(0, 19).replaceAll("-", "").replaceAll(":", "") + "Z";
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const host = new URL(storageOrigin).host;
  const endpointPath = endpoint.pathname.endsWith("/") ? endpoint.pathname.slice(0, -1) : endpoint.pathname;
  const objectPath = urlStyle === "virtual-host"
    ? `${endpointPath}/${key.split("/").map(awsEncode).join("/")}`
    : `${endpointPath}/${awsEncode(bucket)}/${key.split("/").map(awsEncode).join("/")}`;
  const canonicalUri = objectPath;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKey}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": "900",
    "X-Amz-SignedHeaders": "content-type;host",
  };
  const canonicalQuery = Object.entries(query)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${awsEncode(k)}=${awsEncode(v)}`)
    .join("&");
  const newline = String.fromCharCode(10);
  const canonicalHeaders = [`content-type:${contentType}`, `host:${host}`, ""].join(newline);
  const canonicalRequest = ["PUT", canonicalUri, canonicalQuery, canonicalHeaders, "content-type;host", "UNSIGNED-PAYLOAD"].join(newline);
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest).digest("hex")].join(newline);
  const signature = hmac(signingKey(secretKey, dateStamp, region), stringToSign, "hex") as string;
  const uploadUrl = new URL(`${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`, storageOrigin).toString();

  const readQuery: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKey}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": "604800",
    "X-Amz-SignedHeaders": "host",
  };
  const readCanonicalQuery = Object.entries(readQuery)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${awsEncode(k)}=${awsEncode(v)}`)
    .join("&");
  const readCanonicalHeaders = `host:${host}${newline}`;
  const readCanonicalRequest = ["GET", canonicalUri, readCanonicalQuery, readCanonicalHeaders, "host", "UNSIGNED-PAYLOAD"].join(newline);
  const readStringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(readCanonicalRequest).digest("hex")].join(newline);
  const readSignature = hmac(signingKey(secretKey, dateStamp, region), readStringToSign, "hex") as string;
  const mediaUrl = new URL(`${canonicalUri}?${readCanonicalQuery}&X-Amz-Signature=${readSignature}`, storageOrigin).toString();

  return NextResponse.json({
    uploadUrl,
    mediaUrl,
    objectKey: key,
    method: "PUT",
    headers: { "Content-Type": contentType },
    expiresIn: 900,
    maxBytes,
  });
}
