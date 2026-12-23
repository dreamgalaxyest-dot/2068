# DreamGalaxyEST

Competitive gaming, tournament, and live-entertainment platform. This repository is the
fresh foundation of the app: better-auth authentication on PostgreSQL through Drizzle,
with the Dream Galaxy dark theme (Tailwind CSS 4 + shadcn/ui).

## Stack

| Area | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Auth | better-auth (email/password) with the Drizzle adapter |
| Database | PostgreSQL via Drizzle ORM (`pg` pool) |
| Styling | Tailwind CSS 4, shadcn/ui (base-nova, Base UI) |
| Package manager | pnpm 12 (Node 22+) |

## Quick start

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create a PostgreSQL database and copy `.env.example` to `.env.local`, then fill in
   `DATABASE_URL` and generate a `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).

3. Create the schema. Either apply the numbered SQL files in order (they are the
   migration record for the platform database):

   ```bash
   psql "$DATABASE_URL" -f 001-base-schema.sql
   # ...continue with 002, 003, ... as features are added
   ```

   or, for a scratch database, push the Drizzle schema directly:

   ```bash
   pnpm exec drizzle-kit push
   ```

4. Run the dev server:

   ```bash
   pnpm dev          # http://localhost:3000
   ```

Other scripts: `pnpm build`, `pnpm start`, `pnpm lint`, `pnpm typecheck`.

## Project structure

```
app/
  layout.tsx                  Root layout: fonts (Inter, Chakra Petch), theme, metadata
  page.tsx                    Home page
  globals.css                 Dream Galaxy theme (Tailwind 4 tokens + component styles)
  icon.svg, apple-icon.png   Metadata icons
  api/auth/[...slug]/route.ts better-auth catch-all handler (GET/POST)
lib/
  auth.ts                     better-auth instance (server)
  auth-client.ts              Browser auth client (authClient)
  db/
    index.ts                  Drizzle instance over a cached `pg` pool
    schema.ts                 user / session / account / verification tables
  utils.ts                    cn() class-merge helper
components/
  ui/                         shadcn components (button, ...)
*.sql                         Database migrations, applied in numeric order
_unplaced/                    Previous iteration of the codebase, kept for reference;
                              excluded from TypeScript compilation and the build
```

## Authentication

- `lib/auth.ts` creates the better-auth instance. The adapter picks up the schema from
  the Drizzle instance (`lib/db`), so the tables in `lib/db/schema.ts` must keep the
  better-auth model names (`user`, `session`, `account`, `verification`).
- The auth API is mounted at `/api/auth/[...slug]` and works out of the box, including
  `POST /api/auth/sign-up/email`, `POST /api/auth/sign-in/email`, and
  `GET /api/auth/get-session`.
- Browser code uses `authClient` from `lib/auth-client.ts`.
- Column names in `lib/db/schema.ts` intentionally match the quoted camelCase identifiers
  in `001-base-schema.sql`, so Drizzle and the SQL migrations stay in sync.

## Environment variables

| Variable | Scope | Purpose |
|---|---|---|
| `DATABASE_URL` | Server | PostgreSQL connection string. |
| `BETTER_AUTH_SECRET` | Server | Signs sessions and tokens. Required in production. |
| `BETTER_AUTH_URL` | Server | Public app URL; set it when running behind a proxy or custom domain. |

## Deployment

- Set the environment variables above in the host (for example Vercel project settings).
- `next build` does not require a reachable database; connections open lazily per
  request through the `pg` pool.
