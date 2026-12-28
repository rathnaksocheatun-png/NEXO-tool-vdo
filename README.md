# NEXO

Facebook multi-page video publishing SaaS.

## Current repository status
This repository was empty when implementation began. This commit establishes the runnable application foundation; it does not claim that earlier phases or live Meta publishing are already complete.

## Stack
- Next.js App Router + TypeScript
- Prisma + PostgreSQL
- Server-side API routes
- Queue-ready publishing and analytics domain models

## Local setup
1. Install Node.js 20+ and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `APP_URL`.
3. Run `npm install`.
4. Run `npm run db:generate` and `npm run db:push`.
5. Run `npm run dev`.

## Meta integration
Set `META_APP_ID`, `META_APP_SECRET`, and `META_REDIRECT_URI` only after creating/configuring a Meta app. Never commit credentials. Publishing endpoints remain safely disabled until OAuth credentials, permissions, and page tokens are configured and verified.

## Phase 5 scope
AI-assisted content suggestions, analytics snapshots, Reels/Stories publishing metadata, watermark configuration, and final dashboard polish. Live publishing depends on valid Meta access tokens and approved permissions.
