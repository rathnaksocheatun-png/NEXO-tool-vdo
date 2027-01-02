# NEXO

NEXO is a Next.js App Router + TypeScript + Prisma/PostgreSQL SaaS for managing Facebook multi-Page video publishing workflows.

## Honest feature status

### Implemented & verified in this build
- **Facebook Login & encrypted sessions**: AES-256-GCM encrypted, HTTP-only, `SameSite=Lax`, `Secure`-in-production session cookies (`nexo_session`) with daily rotation, expiry, DB existence verification, and CSRF-protected sign-out (`POST /api/auth/logout`). Facebook Login is the only supported sign-in method for this MVP.
- **Meta OAuth & Page management**: Configurable Graph API version (default `v27.0`), timing-safe `state` validation, short-lived to long-lived User token exchange (`fb_exchange_token`), paginated `/me/accounts` discovery, AES-256-GCM encrypted Page access token storage, `/dashboard` Page list showing only the authenticated user's Pages, reconnect flow, and CSRF-protected disconnect (`DELETE /api/pages/[id]`).
- **Persistent drafts**: Authenticated CRUD API (`/api/drafts`, `/api/drafts/[id]`) and upgraded Build Studio (`/build`) supporting `VIDEO`, `REEL`, and `STORY` draft metadata scoped strictly to the signed-in user and owned Pages. Clients cannot spoof `status: "PUBLISHED"` or `metaPostId`.
- **AI content suggestions**: Server-side OpenAI-compatible provider adapter (`OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`) with timeout/rate-limit handling, authenticated `AiSuggestion` history persistence, and clearly labelled `local-template` fallback when no provider key is configured.
- **Security controls**: Same-origin CSRF verification on state-changing routes, sliding-window rate limiting, structured secret-redacted JSON audit logging, strict Zod validation, and automated unit/security tests (`npm test`).
- **Data deletion**: Executable self-service account deletion (`POST /api/account/delete` on `/data-deletion`) using a Prisma transaction that removes only the authenticated user's records, plus Meta's HMAC-SHA256 `signed_request` Data Deletion callback (`POST /api/meta/data-deletion`).

### Features with remaining external requirements or work
- **Quick publishing**: `POST /api/publish` supports Text, Photo, Video, and Reel posts for authenticated users who hold an app role while the Meta app is in Development Mode. Quick Publish can target up to four connected Pages in one run, publishing sequentially and reporting each Page result; failed posts remain available for retry from Saved Drafts. It verifies authentication, Page ownership, CSRF, explicit destination confirmation, and a valid Page token. Meta App Review is required before opening the app to users who do not hold an app role. Page Stories remain disabled until their separate photo/video publishing flows are implemented and verified.
- **Video upload & private storage**: Enabled when `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` are configured with an HTTPS S3-compatible endpoint. Large media files are never stored on the application container filesystem.
- **Watermark rendering/transcoding**: Disabled until `WATERMARK_WORKER_URL` and object storage are configured.
- **Reel publishing**: Uses Meta Page Video Reels `/{page-id}/video_reels` with a START request, hosted-video upload to `rupload.facebook.com`, and a FINISH request. The source video must remain readable from the private object-storage signed URL while Meta fetches it. Publishing still depends on the connected Page token and Meta-side media validation.\n- **Meta Page Insights sync**: `/dashboard` provides a per-Page Sync Insights action. `POST /api/analytics/sync` fetches the last 30 days of `page_media_view`, `page_total_media_view_unique`, and `page_post_engagements`, then stores only values actually returned by Meta. `GET /api/analytics` returns the user's stored snapshots. Insights require `read_insights`, `pages_read_engagement`, the Page ANALYZE task, and a Page with at least 100 likes; most metrics update about once per day.
- **Legal/operator details**: Replace the contact placeholder in `/privacy` and `/data-deletion` with the verified legal operator details before public App Review submission.

## Meta App Review & permissions

NEXO requests the permissions needed for Page discovery, publishing, and Page Insights:
- `pages_show_list`
- `pages_read_engagement`
- `pages_manage_posts`
- `read_insights` (for Page Insights sync only)

While in **Development Mode**, Standard Access works only for users holding a role on the Meta app (Admin, Developer, Tester). To serve external users, complete **Business Verification** and **Meta App Review** for Advanced Access on each permission, and configure the Data Deletion Callback URL to `https://nexo-tool.up.railway.app/api/meta/data-deletion`. If `META_LOGIN_CONFIG_ID` is set, add `read_insights` to that Login for Business configuration before reconnecting the Page.

## Local development

1. Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env` and fill in values (never commit `.env`).
3. Run `npm install`.
4. Run `npm run db:generate`.
5. Run `npm run lint`, `npm test`, and `npm run build`.
6. Start with `npm run dev`.

## Deployment

Railway builds from `Dockerfile` and checks `/api/health`. Required production environment variable names (values stored in Railway only): `APP_URL`, `DATABASE_URL`, `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `META_TOKEN_ENCRYPTION_KEY`. Optional: `SESSION_SECRET`, `META_GRAPH_API_VERSION`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_URL_STYLE`, `WATERMARK_WORKER_URL`.


## Meta Webhooks

- Callback URL: `https://nexo-tool.up.railway.app/api/meta/webhook`
- Configure `META_WEBHOOK_VERIFY_TOKEN` in Railway with a unique random value, then enter the exact same value in Meta Webhooks.
- The GET handshake validates Meta's verify token and returns the challenge. POST events are accepted only when the `X-Hub-Signature-256` HMAC matches `META_APP_SECRET`.
- The endpoint currently verifies and acknowledges events with minimal audit metadata; it does not yet trigger publishing or analytics workflows. Subscribe only to Page fields needed by implemented features.
