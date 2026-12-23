# Portfolio

Personal photography and film site: a colour-sorted photo wall (`/photos`), rolls of short films
(`/films`), a journal (`/journal`), an email newsletter, and a password-protected `/admin` that manages
all of it.

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Prisma 7 on Neon Postgres · Cloudflare R2 · Resend ·
Vercel.

[CLAUDE.md](CLAUDE.md) covers how the code is shaped and why. Beyond that, the code and its comments are
the documentation.

## Setup

Needs the Node version in `.nvmrc`, a [Neon](https://neon.tech) database and a Cloudflare R2 bucket.

```bash
cp .env.example .env    # first: installing generates the Prisma client, which reads it. Then fill it in
npm install
npm run db:push         # creates the tables; point DATABASE_URL at the right database first
npm run dev             # http://localhost:3000
```

Generate the admin password hash, already escaped for `.env`:

```bash
node scripts/hash-password.mjs "your-password"
```

Changing the password also signs out every existing session.

The R2 bucket needs two settings that nothing in this repo can make for you:

- **`ExposeHeaders: ["ETag"]` in its CORS policy.** Uploads cannot be completed without it.
- **An `AbortIncompleteMultipartUpload` lifecycle rule** of a day or two. Otherwise uploads cut off by a
  closed tab stay stored and billed, and do not show in a normal listing.

`npm run check:r2` verifies the credentials and bucket access.

## Scripts

`package.json` has the full list. The everyday ones are `dev`, `build`, `lint`, `typecheck`, `test` and
`test:e2e` (which needs `npx playwright install` once).

`backfill:*` and `recolor:photos` repair older rows. They are dry runs unless you pass `-- --apply`.

## Deploying

Work reaches `main`, which is production, by pull request. CI runs lint, typecheck, unit tests and a build
against its own Neon branch. E2E is left out because it needs its own server and a seeded database.

- **Push schema changes to production before merging the code that needs them**, and keep them additive.
  There is no migration history, so a merge ships code but not schema.
- **Preview deployments share production's database and bucket**, so a preview's `/admin` edits the live
  site. Keep Vercel's Deployment Protection on.
- **Set `RESEND_API_KEY`, `EMAIL_FROM` and `CRON_SECRET` on Production only**, and leave
  `NEXT_PUBLIC_SITE_URL` unset on Preview.
- **Each preview has its own image cache.** Browsing the whole photo wall on one uses up the Vercel plan's
  image transformations again.
