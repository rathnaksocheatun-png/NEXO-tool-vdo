import { z } from "zod";

export const CONTENT_FORMATS = ["TEXT", "PHOTO", "VIDEO", "REEL", "STORY"] as const;
export const LANGUAGES = ["en", "km"] as const;
export const WATERMARK_POSITIONS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
  "center",
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

export const MAX_VIDEO_SIZE_BYTES = 250 * 1024 * 1024; // 250 MB safe default cap

export const aiSuggestSchema = z.object({
  topic: z.string().trim().min(3, "Topic must be at least 3 characters.").max(300, "Topic must be 300 characters or less."),
  format: z.enum(CONTENT_FORMATS).default("VIDEO"),
  language: z.enum(LANGUAGES).default("en"),
});

export const createDraftSchema = z.object({
  pageRecordId: z.string().trim().min(1, "Select a connected Facebook Page."),
  title: z.string().trim().min(2, "Title must be at least 2 characters.").max(140, "Title must be 140 characters or less."),
  caption: z.string().trim().max(5000, "Caption must be 5,000 characters or less.").default(""),
  format: z.enum(CONTENT_FORMATS).default("VIDEO"),
  mediaUrl: z
    .string()
    .trim()
    .url("Media URL must be a valid URL.")
    .refine((val) => val.startsWith("https://"), "Media URL must use https://.")
    .optional()
    .nullable(),
  watermarkText: z.string().trim().max(60, "Watermark text must be 60 characters or less.").optional().nullable(),
  scheduledAt: z
    .string()
    .datetime({ offset: true, message: "Scheduled time must be a valid ISO-8601 timestamp." })
    .optional()
    .nullable(),
});

export const updateDraftSchema = z
  .object({
    pageRecordId: z.string().trim().min(1).optional(),
    title: z.string().trim().min(2).max(140).optional(),
    caption: z.string().trim().max(5000).optional(),
    format: z.enum(CONTENT_FORMATS).optional(),
    mediaUrl: z
      .string()
      .trim()
      .url("Media URL must be a valid URL.")
      .refine((val) => val.startsWith("https://"), "Media URL must use https://.")
      .optional()
      .nullable(),
    watermarkText: z.string().trim().max(60).optional().nullable(),
    scheduledAt: z.string().datetime({ offset: true }).optional().nullable(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "Provide at least one field to update.",
  });

export const watermarkOptionsSchema = z.object({
  text: z.string().trim().min(1).max(60),
  position: z.enum(WATERMARK_POSITIONS).default("bottom-right"),
  opacity: z.number().min(0.1).max(1).default(0.75),
});

export const videoUploadMetadataSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(ALLOWED_VIDEO_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_VIDEO_SIZE_BYTES),
});

export const deleteAccountSchema = z.object({
  confirm: z.literal("DELETE MY NEXO ACCOUNT"),
});

export const publishRequestSchema = z.object({
  draftId: z.string().trim().min(1),
  confirmDestination: z.literal(true),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

