# Deploying Seekquel

The target is the same providers as Kindly, with separate Seekquel resources:

| Component                              | Provider | Configuration                     |
| -------------------------------------- | -------- | --------------------------------- |
| React/Vite frontend                    | Vercel   | `vercel.json`                     |
| Express API and OpenAI integration     | Railway  | `Dockerfile`, `railway.json`      |
| PostgreSQL and email/password identity | Supabase | `migrations/`, server environment |

The GitHub repository is `https://github.com/shafayet98/seekqual`. The app’s display name remains Seekquel. This document is a deployment runbook, not evidence that these services have been created or deployed.

## 1. Create the Supabase projects

Create a **new Seekquel project**, and a separate test project if doing live integration testing. Do not point this app, tests, seed scripts, or migrations at Kindly’s database.

Choose a database region close to the intended audience and host the Railway API as close to that region as practical.

Get the project URL, publishable key, and **session-pooler PostgreSQL URL (port 5432)**. The API is a persistent process with a small pool. Copy the password-encoded connection URI from Supabase’s Connect dialog. Database connections use certificate-verified TLS outside localhost. If Node cannot verify the database certificate, download the project CA from Supabase and set `DATABASE_SSL_CA` to its PEM text; do not disable verification.

In Authentication:

- Open **Authentication > Sign In / Providers**, keep email/password sign-in and user signups enabled, and turn **Confirm email** **off**. Depending on the dashboard layout, this setting appears in User Signups or the Email provider's configuration. Save before testing registration.
- Registration returns an authenticated session immediately. If Supabase still requires confirmation and returns no session, the API reports registration unavailable and logs the configuration instruction instead of telling users to check email.
- Set **Site URL** to the canonical frontend origin: `https://seekqual.vercel.app` for the current deployment. For local development the API's `SITE_URL` remains `http://localhost:5173`.
- No custom SMTP, email provider, email template changes, OTP codes, confirmation callback allow-list, or email recovery setup is required. Email addresses are accepted without proof of ownership.
- Users can change their password in Settings by entering their current password. There is no email-based forgotten-password recovery. Account owners who lose their passwords need administrator assistance; do not provide password resets based solely on knowing an email address.
- Older confirmation and recovery URLs lead to password sign-in. Previously created accounts remain intact. If an earlier test account is still marked unconfirmed and sign-in is blocked, a project administrator may need to confirm that account once in Supabase using a trusted administrative workflow.
- Historical migration files remain unchanged. The unused password-recovery table is retained so existing deployments keep their migration checksums and data.

## 2. Apply schema migrations

Add the new Seekquel credentials to the local ignored `.env`. No hosted credentials are required in Vercel’s frontend environment.

```sh
npm ci
npm run db:migrate
```

Migrations are transactional, checksum-checked, and serialized with a PostgreSQL advisory lock. They are **not run during API startup or automatically on deployment**. The API refuses to start if a migration is missing or has changed. For later changes, add a new numbered SQL file; do not edit an applied migration.

Tables have row-level security enabled with no browser policies. The server-only PostgreSQL connection checks identity and ownership. Profiles reference Supabase identities, and deletion of an identity cascades to its app records.

## 3. Decide whether to import existing local data

The previous `data/seekquel.db` and its companion files are preserved. The new application does not silently migrate or overwrite them.

Preview the import without any writes or Supabase requests:

```sh
npm run data:import
# Or: npm run data:import -- --source /absolute/path/seekquel.db
```

To import, use a separate empty Seekquel Supabase project, back up the source with SQLite’s backup facilities, and set `SUPABASE_SECRET_KEY` **only in the local environment used by the importer**. Then explicitly apply:

```sh
npm run data:import -- --apply
```

The importer reads the source database in read-only mode, preserves account and puzzle IDs, and copies profiles, avatars, puzzles, saves, vocabulary, and play history. Existing PostgreSQL rows are not overwritten. Auth identities are created before the database transaction, so an interrupted import can leave identities without app profiles; a retry recognizes matching identities and completes the data import. Conflicting identities cause a failure rather than silently reassigning ownership.

**Local scrypt passwords cannot be copied into Supabase Auth.** Imported users receive a random unknown password. Since this app has no email recovery, arrange a trusted administrator-assisted password setup before importing accounts that need to sign in. The importer neither sets known passwords nor sends emails. Existing local sessions are not transferred.

Finally add the sample library:

```sh
npm run db:seed
```

Seeding is idempotent and preserves imported library puzzles and existing user creations.

## 4. Configure Railway

Create a new Railway service from the GitHub repository and select `main`. The checked-in configuration builds the Node 22 Docker image, starts `node server/index.js`, and checks `/health`. The API binds to Railway’s supplied `PORT`. No persistent disk is needed for app data.

Set these Railway variables:

| Name                       | Value                                                                                                     |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                 | `production`                                                                                              |
| `SITE_URL`                 | The exact canonical frontend origin, e.g. `https://YOUR-WEB.vercel.app`                                   |
| `SUPABASE_URL`             | New Seekquel project URL                                                                                  |
| `SUPABASE_PUBLISHABLE_KEY` | Project publishable key                                                                                   |
| `DATABASE_URL`             | Session-pooler connection URI                                                                             |
| `DATABASE_SSL_CA`          | Optional database CA PEM if required                                                                      |
| `OPENAI_API_KEY`           | Dedicated server-side OpenAI key                                                                          |
| `OPENAI_MODEL`             | `gpt-4.1-mini`, or the model tested for this app                                                          |
| `TRUST_PROXY`              | Explicit trusted proxy hop count; typically `1` for Railway’s edge; verify with the deployed request path |

Keep one API replica initially: rate-limit counters are in memory. Multiple replicas require a shared rate-limit store. Database play-session mutations are already protected by PostgreSQL transactions, row locks, and a partial unique index.

Generate Railway’s public HTTPS domain. Check `https://YOUR-API.up.railway.app/health` returns `{"ok":true}`. Production startup requires the database and Supabase Auth settings; it cannot fall back to the local database.

## 5. Configure Vercel

The checked-in `vercel.json` uses a reserved `.invalid` API destination on purpose. Replace it **before connecting/deploying Vercel**:

```sh
npm run configure:vercel -- https://YOUR-API.up.railway.app
```

Review and commit the updated `vercel.json`. This command only edits a local configuration file; it does not deploy anything.

Import the repository as a Vite project. The configuration installs dev dependencies for the build, runs `npm run build`, and publishes `dist`. The project uses Node 22. Only `main` is enabled for deployments.

`/api/*` rewrites to Railway before the frontend SPA fallback. Other frontend paths such as `/puzzle/...` and `/login` load the React app. API requests and HttpOnly auth cookies share the public web origin; the frontend does not need API tokens, Supabase secrets, or OpenAI keys. Do not put secrets in `VITE_*` variables.

The API explicitly accepts `SITE_URL` as its trusted browser origin even when the proxy rewrites Host. It rejects arbitrary forwarded-host headers. API responses use `Cache-Control: no-store` so a CDN cannot cache sessions or private puzzles.

OpenAI requests have a 90-second application timeout, below Vercel’s documented 120-second external proxy timeout. If production latency regularly approaches this, move scanning to a queued job workflow instead of increasing request duration blindly.

## 6. Smoke-test the hosted setup

Use your own beta account and book photos:

1. Register a fresh email/password account and confirm immediate sign-in, profile creation, and no confirmation email step. Sign out and sign back in with the same credentials. Reject duplicate registration and an incorrect password.
2. Sign in, save a puzzle, edit the profile, upload an avatar, and sign out.
3. In Settings, change the password using the current password. Confirm the old password fails, the new one works, and older sessions no longer work. Check that old email links lead to password sign-in.
4. Generate an English puzzle and translated puzzles from Bengali, Indonesian, French, and Spanish pages. Check rejection of a wrong selected language and unsuitable images.
5. Publish a puzzle, play it from another account, and verify server-recorded time and the public leaderboard.
6. Check narrow phone layouts, dark-mode persistence, direct puzzle links, and refreshing `/settings` or `/login`.
7. Restart/redeploy Railway and confirm profiles and puzzles persist in Supabase.

Hosted Supabase, Railway networking, Linux container execution, and Vercel rewrites require these live checks; local tests use a PostgreSQL engine and mocked external services.

## 7. Release workflow

GitHub Actions runs syntax/config checks, isolated PostgreSQL/auth/translation/UI tests, and the production frontend build. Protect `main` with the `check` job before enabling automatic deployments. Configure both provider integrations to use `main`; CI alone does not enforce branch protection.

Apply backward-compatible migrations deliberately before merging code that depends on them. Then merge to `main` to deploy the frontend and API. Keep new database changes compatible with the previously deployed API while the two services roll out.

Use the chosen canonical domain consistently in `SITE_URL` and Supabase Authentication URL configuration; redirect alternate frontend domains to it. Configure Supabase backups and verify a restore before a public launch.

Official references: [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [external rewrites](https://vercel.com/docs/routing/rewrites), [Express on Railway](https://railway.com/guides/express), [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase Auth](https://supabase.com/docs/guides/auth).
