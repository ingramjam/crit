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

## Private staging deployment (Vercel + Supabase)

The repository is wired for a **private staging preview**, not a public,
production launch. Hosted previews use PostgreSQL, private Supabase Storage,
signed direct uploads, and HMAC-hashed member passphrases. Keep staging
credentials and data separate from any production project. Supabase Auth is
not used; access remains invite/passphrase based.

### 1. Create a staging Supabase project

Create a new Supabase project for staging. In **Project Settings → API**, copy
the project URL, anon key, and service-role key. The service-role key is a
server secret; never add it to client code or commit it. The deployment build
creates the private `crit-vault-assets` bucket and enforces the 25 MB file
limit and supported content types.

In the project’s database connection settings, copy:

- The **transaction pooler** connection string for `DATABASE_URL` (normally
  port `6543`; include `pgbouncer=true` if the dashboard’s connection string
  does not already include it).
- A **session pooler** connection string on port `5432` for `DIRECT_URL`.
  This is used by Prisma migrations during Vercel builds. Use the dashboard’s
  connection strings rather than constructing one manually.

### 2. Connect Vercel to GitHub

Import `ingramjam/crit` as a Vercel project and select the
`agents/lets-build-it` branch for the preview you want to test. The checked-in
`vercel.json` runs PostgreSQL client generation, migrations, staging
bootstrap, and the Next.js build. Restrict preview deployments with Vercel
Deployment Protection so only invited testers can open the demo.

Add these **Preview** environment variables in Vercel. Use the same values for
all preview deployments that share this staging database:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_DEV_MODE` | `false` |
| `DATABASE_URL` | Supabase transaction pooler URL |
| `DIRECT_URL` | Supabase session pooler URL |
| `SESSION_SECRET` | New random secret of at least 32 characters |
| `PASSPHRASE_PEPPER` | Separate new random secret of at least 32 characters |
| `SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_URL` | The same Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `BOOTSTRAP_ADMIN_EMAIL` | Email address for the initial owner |
| `BOOTSTRAP_ADMIN_PASSPHRASE` | Initial owner passphrase, at least 24 characters |

Generate secret values locally (do not paste secrets into chat or commit
them):

```sh
openssl rand -base64 48
```

Set `RESEND_API_KEY`, `EMAIL_FROM`, and `ADMIN_TEST_EMAIL` only if you want to
test email dispatch. Without Resend configuration, hosted dispatch returns a
clear `503` and sends no mail. The bootstrap passphrase is used only when the
database has no owner; subsequent builds do not change it. If the bootstrap
must be repeated from scratch, use a fresh staging database.

### 3. Deploy and test

Save the Preview variables, then push a commit to the selected branch. Vercel
builds the preview and runs the migrations/bootstrap. After the deployment
is ready, use the bootstrap owner email and passphrase at the access gate.
Create member invites in `/admin/members`; share each generated invite token
and passphrase through a private channel. Uploaded reference images and
artwork are stored in the private Supabase bucket; application routes enforce
member/admin sessions before serving them.

Local development remains SQLite-backed and unchanged. Run
`npm run db:deploy:staging` only against a staging Supabase database with the
required environment variables set; do not run it against production without
a reviewed migration and backup plan.

This staging setup still needs operational hardening before a public launch:
monitoring, backups/retention, rate limiting, production email-domain setup,
and review of dependency advisories and provider limits.
