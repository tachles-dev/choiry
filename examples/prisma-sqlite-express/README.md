# Prisma SQLite + Express + Choiry example

This folder is a standalone example app that follows the Prisma ORM + SQLite quickstart, with an Express server and a `choiry.config.ts` that runs `@tachles/choiry` against the Prisma schema.

## Setup

1) Install deps

- `npm install`

2) Create `.env`

- Copy `.env.example` -> `.env`

3) Initialize DB + generate Prisma client

- `npx prisma migrate dev --name init`
- `npx prisma generate`

4) Generate Choiry outputs (reads `prisma/schema.prisma`)

- `npm run choiry:version`
- `npm run choiry:generate`

5) Start the server

- `npm run dev`

Then open:

- `http://localhost:3000/` (vanilla HTML dashboard)

Or hit endpoints directly:

- `POST http://localhost:3000/seed` (reset + seed 100 users / 1000 posts)
- `GET  http://localhost:3000/users`
- `GET  http://localhost:3000/api/analytics/overview`

## Debugging the original issue

This repo intentionally exercises a few “footgun” combinations that commonly cause confusing errors:

- **ESM vs CJS mismatch**: if `package.json` says `"type": "commonjs"` but `tsconfig.json` emits `module: "ESNext"`, you’ll get runtime import/require weirdness.
- **TS config loading at runtime**: `choiry.config.ts` is TypeScript, so the CLI needs a runtime transpiler (`ts-node`). If the published package doesn’t ship `ts-node` as a runtime dependency, config loading fails.
- **Env vars**: Prisma config calls `env("DATABASE_URL")`; if you only have `.env.example` but not `.env`, Prisma will fail before anything else.
- **npx caching**: `npx @tachles/choiry@latest` can still run an older cached copy in some cases. Always verify with `--version`.

If you’re actively developing Choiry in this workspace, prefer running the **local** CLI so you’re testing the current code:

- `npm run choiry:version:local`
- `npm run choiry:generate:local`
- `npm run choiry:watch:local`

If `choiry generate` fails to load `choiry.config.ts`, run:
- `npm run choiry:version`
- `npx @tachles/choiry@latest generate --config ./choiry.config.ts`

This forces `npx` to use the latest published version (avoids old cached versions).

## Seed scripts

- `npm run db:setup` (reset migrations + seed dataset)
- `npm run db:seed` (just seed; also used by `POST /seed`)
