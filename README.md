# CRIT // THE VAULT

Phase 1 foundation for an invite-only design sprint club. The current screen is
a skin and sound preview, **not** a functioning access gate or sprint. Auth,
uploads, ballots, admin, dispatch, and hosted services are not implemented.
Do not deploy this preview as a production application.

## Local setup

Use Node.js 22.18 or newer and npm.

```sh
npm install
cp .env.example .env
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Open http://localhost:3000. The seed creates six example-only members (one
owner and five members), an active drop with three placeholder references,
and an archived drop with a sample winner. It does not create login credentials.
It is safe to rerun without duplicating those records. The SQLite database is
local to `prisma/dev.db`; do not commit it.

```sh
npm run lint
npm run typecheck
npm run build
```

Sound starts muted and must be enabled by a user gesture. The preview buttons
exercise the cues without starting a sprint. `NEXT_PUBLIC_DEV_MODE` is not a
security boundary; the seed also checks that `NODE_ENV` is not production.

## Future production integration

The planned deployment uses Vercel, Neon PostgreSQL, Supabase Auth and Storage,
and Resend, subject to current free-tier limits. The PostgreSQL migration is a
schema starting point, not a connected production backend: authentication,
authorization, database configuration, storage policies, secrets, transactional
deadline enforcement, and email delivery must be completed and tested first.
No hosted keys are needed for the local preview.

The current dependency audit reports vulnerabilities in transitive Next.js
and Prisma dependencies. Resolve and re-audit them before any production
deployment; the fixes currently suggested by npm include major upgrades.
