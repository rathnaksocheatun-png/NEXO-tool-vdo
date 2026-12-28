# NEXO

NEXO is a Next.js application scaffold for a Facebook multi-page video publishing SaaS.

## Important current status

The GitHub repository was empty when work began in this session. The current code is a new foundation and dashboard preview, **not a continuation of verified Phase 0–4 implementation**. Do not represent it as production-ready or as having completed Phase 5.

Implemented in this scaffold:
- Next.js App Router + TypeScript dashboard
- Prisma/PostgreSQL schema for users, Pages, publishing jobs, analytics snapshots, and AI suggestions
- Health endpoint
- Meta OAuth authorization redirect starter
- Local-template content suggestion endpoint and Build Studio UI
- Privacy and data-deletion information page templates
- Docker/Railway build configuration and CI workflow

Not yet implemented or verified:
- Real user authentication, sessions, authorization, and account recovery
- Complete Meta OAuth callback, secure token encryption/storage, Page selection, and token refresh
- Actual AI provider integration
- Actual analytics ingestion from Meta
- Real video upload, scheduled publishing worker, and Facebook Reels/Stories publishing
- Video watermark rendering/transcoding pipeline
- Executable account/data deletion workflow
- End-to-end tests, successful CI run, and a verified live deployment

## Local setup

1. Use Node.js 20+ and PostgreSQL.
2. Copy .env.example to .env and set DATABASE_URL and APP_URL.
3. Run npm install.
4. Run npm run db:generate and npm run db:push.
5. Run npm run dev.

## Meta configuration

Create and configure a Meta developer app first. Set META_APP_ID, META_APP_SECRET, and META_REDIRECT_URI as server-side environment variables. Never commit secrets. Real publishing requires valid Meta authorization, required permissions, Page access tokens, and any applicable Meta App Review/Business Verification.

## Deploy

Railway can build from the included Dockerfile and use /api/health as the health check. Configure PostgreSQL and environment variables in Railway before expecting database-backed features to work.

The privacy and data-deletion pages are templates; replace operator/contact placeholders and implement the actual deletion workflow before public launch.
