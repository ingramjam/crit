# CRIT // THE VAULT

A local-development build of an invite-only weekly graphic-design sprint club.
It includes the member flow, private local file handling, a sealed blind ballot,
an archive, and a role-protected admin control plane.

## Run locally

Requirements: Node.js 22.18+ and npm.

```sh
npm install
cp .env.example .env
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Open http://localhost:3000. The repeatable development seed creates an owner,
five members, a single-use invite, one active drop with three sample references,
and one past archive entry. The seed contains fictional `.test` email addresses
and does not send mail or create real credentials.

Local development passphrases are `CRIT-001-VAULT` through `CRIT-006-VAULT`.
The single-use invite token is `DEMO-INVITE-002`; it can only be used once.
With a fresh database, member `#001` is the owner. Never use these credentials
or fixtures outside local development.

```sh
npm run lint
npm run typecheck
npm run build
```

`npm run db:seed` is also available to reseed. Local SQLite data is stored in
`prisma/dev.db`; private artwork and uploaded reference images are in
`.local-uploads/`. Both paths are ignored by Git.

## Implemented local flows

- Passphrase and hashed, expiring, single-use invite access; signed `HttpOnly`,
  `SameSite=Strict` local member sessions.
- Acknowledgment cards, two-second press-and-hold initiation, and a database
  timer which refreshes cannot reset. The last sprint must end before the
  configured ballot opening time.
- Private PNG/JPG/WEBP/PDF/ZIP submissions up to 25 MB, server-side file
  signatures, required reference notes, whitelisted medium tags, and ZIP
  downloads for three references.
- Blind gallery and three sealed votes per member. Database constraints enforce
  the vote slots and duplicate-vote rules. Own entries are excluded. Reveals
  use vote totals, then earliest submission, then stable ID as a tie-break.
- Ballots are selected by drop and can run alongside a later drop's sprint;
  submission windows themselves cannot overlap.
- Archive winner reveal and configured non-winner purge.
- Owner/curator/moderator-scoped member, import, suppression, invite, drop,
  dispatch-preview, emergency, and audit tools under `/admin`.
- Resend can be exercised locally only when `RESEND_API_KEY`, `EMAIL_FROM`, and
  (for tests) `ADMIN_TEST_EMAIL` are configured. Without a Resend key, dispatch
  writes a preview to the server console and does not send.

Development timer jumps, demo passphrases, SQLite access, local file storage,
and the local admin plane are disabled outside `NODE_ENV=development` with
`NEXT_PUBLIC_DEV_MODE=true`. These settings are development guards, not a
production security boundary.

## Production status

This is **not production-ready** and is not configured for deployment. The
runtime currently uses SQLite and private local-disk storage. Supabase Auth,
Neon/PostgreSQL runtime wiring, Supabase Storage policies, production session
management, scheduled jobs, and a production email domain are not connected.
`db/postgres/migrations/` is a PostgreSQL schema migration starting point, not
a tested live migration or deployment configuration.

Before deploying, design and test a production storage/database adapter, wire
real RBAC-backed authentication, run migrations against a disposable
PostgreSQL database, configure private object storage and retention, set
separate production secrets, and resolve free-tier quotas and operational
limits with the selected providers. A locally confirmed free tier is not
guaranteed. The current dependency audit also reports transitive advisories;
re-audit and resolve them before deployment.
