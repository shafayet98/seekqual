# Seekquel

Turn a book page into an English word search, learn the words you find, and share puzzles with other readers. Supported page languages are English, Bengali, Indonesian, French, and Spanish. The app includes responsive Bootstrap layouts, light/dark themes, profiles, saved puzzles, publishing, server-verified completion times, and public leaderboards.

## Deployment architecture

The target setup follows Kindly’s providers:

- **Vercel:** React/Vite frontend, with same-origin API rewrites.
- **Railway:** Express API, image processing, and OpenAI requests.
- **Supabase:** PostgreSQL and email/password authentication.

See **[the deployment runbook](docs/DEPLOYMENT.md)** for project creation, environment variables, migrations, optional local-data import, password authentication, hosted checks, and the release workflow. The GitHub repository is [shafayet98/seekqual](https://github.com/shafayet98/seekqual).

## Local development

Requires **Node.js 22** and npm.

```sh
npm ci
cp .env.example .env
npm run dev
```

Open **http://localhost:5173**. Vite forwards `/api` to Express on port 3001 while preserving the browser’s Host header.

Without Supabase credentials the app uses an embedded PostgreSQL engine (PGlite) at `data/seekquel.postgres`. You can browse the seeded library and play as a guest. Account operations require a separate Seekquel Supabase project. Tests inject their own fake identity provider; this provider is never loaded by the running app.

To enable accounts, fill in `.env`:

```dotenv
SITE_URL=http://localhost:5173
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
DATABASE_URL=
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4.1-mini
```

Use your new Seekquel project’s PostgreSQL **session-pooler** connection string, and disable **Confirm email** in Supabase Auth as described in the deployment runbook. Restart the development servers after changing `.env`.

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

PGlite is a local convenience, not the production datastore. Hosted startup requires PostgreSQL, Supabase Auth, and an HTTPS `SITE_URL` and refuses to run with missing/outdated migrations.

## Existing local accounts and puzzles

The old SQLite database `data/seekquel.db` is preserved. Nothing imports, deletes, or modifies it automatically.

```sh
npm run data:import
```

This is a read-only preview. Follow the [import instructions](docs/DEPLOYMENT.md#3-decide-whether-to-import-existing-local-data) before explicitly applying an import. Local passwords are incompatible with Supabase Auth and are not copied; imported users need a trusted administrator-assisted password setup. No import emails are sent automatically.

## Authentication and privacy

Supabase handles email/password accounts and token refresh. Disable **Confirm email** in the project so registration signs users in immediately. No email provider is required; email verification and email-based password recovery are not part of the app. The API verifies identities with Supabase `getUser`; it never trusts the user embedded in a browser cookie. Session cookies are HttpOnly, SameSite=Lax, and Secure in production. The browser interacts through `/api`; Supabase credentials and OpenAI secrets remain on the server.

App session IDs are recorded so logout and password changes revoke access at the app layer. Password changes require the current password. Legacy email callback URLs redirect only to the configured frontend’s password sign-in page.

PostgreSQL tables have row-level security with no direct browser policies. The API’s server-only database connection enforces ownership. Public profile responses omit email addresses, and private puzzles remain creator-only. User deletion through Supabase cascades to profiles and dependent app records.

Uploaded book photos are normalized and sent to OpenAI with `store: false`. The app validates page quality, the selected/detected language, original-script prose, the English passage, and candidate words. It saves puzzle/vocabulary data and the source-language code, not the photo, complete source passage, or translation. Profile photos are resized to 256px JPEGs and stored in PostgreSQL. OpenAI’s own data handling terms apply; AI classification and translations can make mistakes.

Guests can resume unfinished puzzles through a browser cookie. Their games do not appear on a profile or the signed-in leaderboard. Time continues while away; it is measured by the server.

## Commands and verification

```sh
npm run check
npm test
NODE_ENV=production npm run build
```

Tests always create isolated in-memory PostgreSQL databases. They never load `.env`, connect to `DATABASE_URL`, call live Supabase/OpenAI, or send emails. Coverage includes migrations, password authentication, ownership, uploads and translation, saved puzzles, concurrent play mutations, server timing, profiles, themes, and React UI interactions.

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

Browser tests cover desktop, phone, and small-phone widths. They route intercepted requests to the real API with an isolated database; no local listening port is required. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` for an existing Chromium installation. Screenshots go to `test-results/`.

The restricted development workspace blocks Chromium launch and live provider connections. Cloud PostgreSQL connectivity, proxy behavior, and live AI calls must be verified after credentials and hosting are configured.

## Source map

```text
src/App.jsx             Pages, account flows, and puzzle interaction
src/api.js              Same-origin API client
src/styles.css          Responsive Bootstrap customization
src/themes.css          Light/dark presentation
src/hero.css            Original book-page illustration
server/index.js         Configured API process and graceful shutdown
server/app.js           Routes, origin checks, authorization, uploads, timing
server/auth.js          Per-request Supabase SSR client and verified identities
server/database.js      PostgreSQL/PGlite adapters and migration verification
server/db.js            Seed library and batched public summaries
server/import-legacy.js Explicit legacy-data import logic
server/ai.js            OpenAI image reading, translation, and vocabulary
migrations/             Versioned PostgreSQL schema and access rules
shared/languages.js     Supported source languages
scripts/                Development, migration, import, and deployment helpers
tests/                  Isolated engine, API, auth, migration, and UI tests
```

## Third-party code

Bootstrap 3.4.1 CSS is bundled for offline use, with its copyright notice retained and unused Glyphicons font declarations removed. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Icons are Lucide; optional Google Fonts are DM Sans and Instrument Serif. Sample puzzles reference public-domain books or Seekquel Originals and do not claim to represent live user activity.
