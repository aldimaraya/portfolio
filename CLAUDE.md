# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev              # dev server (Turbopack), http://localhost:3000
npm run build            # production build
npm run lint             # eslint
npm run typecheck        # tsc --noEmit
npm test                 # vitest unit tests (tests/unit/**)
npm run test:watch
npm run test:e2e         # playwright (tests/e2e); needs `npx playwright install` once
npm run db:push          # push prisma/schema.prisma to Neon
npm run db:generate      # regenerate Prisma client (also runs postinstall)
npm run db:studio
npm run check:r2         # scripts/check-r2.mjs — verify R2 credentials/bucket
npm run backfill:photos  # one of several backfill:* scripts; all dry runs unless passed `-- --apply`
npm run recolor:photos   # scripts/recolor-photos.mjs — re-derive OKLab colour stats
```

Single test: `npx vitest run tests/unit/photo/border.test.ts`, or `-t "name"` to filter by test name.
Single E2E: `npx playwright test tests/e2e/<file> -g "name"`.

Use the Node version in `.nvmrc`. `npm run test:e2e` reuses an already-running dev server locally, so its
environment is whatever that server was started with — and locally that means the live database and bucket.

## Stack

Next.js 16 (App Router) + React 19 + TypeScript · Tailwind v4 (theme tokens live in an `@theme` block in
`src/app/globals.css`; there is no `tailwind.config.ts`) · Prisma 7 on Neon Postgres · Cloudflare R2 for
media · `mediabunny` over WebCodecs for the in-browser video re-encode · `bcryptjs` + `jose` for the
single-admin session · Zod 4 · Vitest + Playwright · Vercel.

## Architecture

Three public surfaces under `src/app/(site)`: **photos** (`/photos`, colour-sorted photo wall), **films** (`/films`, a list of
clips grouped into rolls, each with its own page at `/films/[id]`), **journal** (posts built from blocks in a
visual editor — `lib/post/`). A newsletter (`lib/newsletter/`) emails subscribers when something new goes up.
One password-protected `src/app/admin` area manages all of it.
The first two were `/stills` and `/motion` and still are internally — `ContentKind`, `components/stills`,
`components/motion`, `lib/admin/{stills,motion}` — because some of those are stored values; `next.config.ts`
redirects the old URLs, which sent newsletters link to. Use the new names in anything a visitor or the admin reads.
Shared domain logic lives in `src/lib/<concern>/`, and every pure module there has a mirrored suite in
`tests/unit/<concern>/`.

Load-bearing constraints — these are why the code is shaped this way:

- **Derived data is computed once, in the browser, at upload time.** Average colour (`lib/color/analyze.ts`),
  border insets (`lib/photo/border.ts`), compression (`lib/photo/compress.ts` + `trim-client.ts`), and video
  sprite sheets (`lib/video/sprite.ts`) all run client-side and are stored on the row. There is no
  server-side image or video processing. Rendering a public page is a plain database read.
- **Media never passes through the app server.** Browser → R2 over presigned *multipart* URLs
  (`lib/storage/multipart.ts`, `app/api/upload/*`), so a 1 GB upload failing at 90% does not restart. Video
  is served straight from R2/CDN; only photos take the `next/image` hop. The exceptions are the two
  admin-only same-origin reads sharing `lib/storage/media-source.ts` — `app/api/admin/photo-source`, so
  the border trimmer can get untainted canvas pixels, and `app/api/admin/video-source`, so a stored clip's
  scrub preview can be regenerated. Both are session-gated and restricted to keys inside our own bucket.
- **Wall order is fully derived from colour, in OKLab.** Photos have no manual sort column:
  `lib/color/sort.ts` produces a monochrome band dark→light followed by a cool→warm sweep, and
  `lib/photo/justify.ts` packs that order into justified rows. It sorts on `warmth` — the average colour
  projected onto one cool↔warm axis — **not** on hue: measured across this library, half to two-thirds of
  a typical frame's colour cancels out (sky against land), so a dominant hue is the winner of a very close
  election and orders the wall by noise. Warmth stays meaningful when nothing dominates. `isMonochrome` is
  deliberately measured differently, from per-pixel RMS chroma before any cancellation, so a red car
  against a cyan sky is not filed as black-and-white. Videos, by contrast, do have a manual `sortOrder`,
  comparable only within one roll.
- **A photo's EXIF never reaches the stored copy, on purpose.** `prepareUpload` (`lib/photo/trim-client.ts`)
  always re-encodes a file that carries EXIF through a canvas before it reaches R2, so a photo's GPS
  coordinates are never published — see `keepsOriginal`. That means `Photo.takenAt` (`lib/photo/date.ts`),
  prefilled from `DateTimeOriginal` at upload, cannot be recovered later from anything already stored: once a
  photo is uploaded without it, the date is gone for good and has to be typed in by hand.
- **Filters are OR within a type, AND across types**, and live in the URL query string
  (`lib/filters/parse.ts` ↔ `apply.ts`) so filtered views are shareable. Filtering runs in the browser.
- **`prefers-reduced-motion: reduce` disables sprite animation entirely**, not just softens it.
- **The motion page's projector reports scrolling; it never drives it.** The roll used to be a sticky
  viewport with a `translateY` mapped off `window.scrollY`, which is what made it scroll strangely on a
  phone. What survives is decoration only: `MotionRoll` writes `--perforation-offset` and `--spool-turn`
  from that same `scrollY`, and deleting its effect changes nothing about how the page scrolls. Keep it
  that way — the perforation pitch and the spool's gearing are two readings of one number, so a change to
  `PERFORATION_PITCH` must stay in step with `.film-rail`'s `background-size`. The gate spool on a clip
  page is the exception that loops, and only while `data-playing` is true.
- **Video is re-encoded in the browser as soon as it is picked**, not on a server:
  `lib/video/transcode-client.ts` drives WebCodecs through mediabunny to hit 1080p H.264 at ~6 Mbps. Still
  no ffmpeg and no wasm, so the no-server-side-processing rule holds. The trigger is **bitrate, not file
  size** (`lib/video/transcode.ts`) — size cannot tell a fine ten-minute clip from an unencoded
  twenty-second one. The encode runs **on pick**, while the form is filled in, and save waits for it;
  swapping or removing the clip aborts it, and every async step checks the `pickId` counter so a superseded
  pick never writes to the form. Frames are grabbed from the encode, so the preview and stored
  `width`/`height` describe the uploaded bytes. **Desktop only** (`isHandheld`): the output is buffered
  whole in memory at ~45 MB/min, which kills a phone tab — lifting that means a streaming target feeding the
  multipart uploader. Undecodable input (ProRes), an encode that saves nothing, and an encode that throws
  all fall back to uploading the original rather than blocking; Cancel drops the pick rather than uploading
  the master. **A dropped audio track is refused**, because mediabunny leaves a conversion valid after
  discarding one — the default is a silently published silent clip, and Safari before 26 has no audio
  classes at all. Regenerating preview frames must never re-encode: the stored clip already is the encode.
  4K masters stay offline; the encode is lossy and one-way.
- **Every public page is static or SSG**, so the `revalidatePath` calls in the admin actions are the only thing
  that updates one after an edit, and `next build` needs a reachable `DATABASE_URL`. Reading `cookies()` or
  `searchParams` in a public page or layout makes it dynamic; do that on the client instead.
- **Only production emails subscribers** (`lib/newsletter/send.ts`): elsewhere, anyone not in
  `NEWSLETTER_TEST_EMAIL` is dropped, because dev and previews read the real subscriber list. Publishing only
  queues an `Announcement`; nothing sends on a timer — the admin's "Send now" is the only way a batch goes out.
  There was a daily cron, removed because Hobby fires it at no predictable time; there are no crons now, so
  week-old unconfirmed signups are cleared by the next signup instead.
- **Likes and views are fetched after hydration, never rendered into a page** (`components/engagement/`,
  `app/api/engagement/*`): the pages are static and shared by every visitor, so their HTML cannot say who
  liked what. Views are recorded only when `VERCEL_ENV` is `production` — dev and previews share the live
  DB. Neither views nor new likes are taken from the admin's own browsers: signing in sets a year-long cookie that
  outlives the session (`lib/engagement/uncounted.ts`). No IP or cookie value is stored, only hashes
  (`lib/engagement/visitor.ts`). The admin's charts group views by the admin's timezone, from `View.seenAt`
  (`lib/admin/time-zone.ts`); `View.day` stays UTC, because the visitor hash is keyed by it.

## Conventions that bite

- **Next 16:** the auth gate is `src/proxy.ts` exporting `proxy` — `middleware.ts`/`middleware` is
  deprecated and will not run. `cookies()`, `headers()`, `params`, and `searchParams` are all async.
- **Prisma 7:** `schema.prisma` carries no `url`; Migrate reads `prisma.config.ts` and the runtime client
  needs the Neon adapter. `lib/db.ts` exports `db` as a lazy Proxy so importing a module that mixes pure
  helpers with queries does not demand a live `DATABASE_URL` (unit tests rely on this) — never replace it
  with a top-level `new PrismaClient()`.
- **`revalidatePath(path, 'layout')` takes the route, not the URL.** The public pages sit in the `(site)`
  group, and Next tags a page's layouts by route — `/(site)/films/layout` — so `revalidatePath('/films',
  'layout')` matches nothing and fails silently; /films (then /motion) updated only on deploys for months because of it.
  Use `FILMS_LAYOUT` / `JOURNAL_LAYOUT` from `lib/revalidate.ts`. A plain `revalidatePath('/photos')`
  matches the pathname tag and is fine.
- **Never `window.history.replaceState` the query string on a page whose server actions revalidate.** Next
  adopts the URL but keeps the page tree keyed by the old query, so the next revalidating action re-renders a
  "new" page segment and scrolls the window to the top — once per URL change, so it reads as random. The admin
  libraries move their query through `router.replace(…, { scroll: false })` via `useQuerySync` / `replaceUrl`; the public
  stills wall can write history directly only because nothing there calls a server action.
- **Auth is checked twice.** `proxy.ts` gates `/admin/*` pages, and every server action and route handler
  re-checks with `isAuthenticated()` / `requireSession()` (`lib/auth/guard.ts`), because server actions are
  publicly reachable endpoints regardless of which page rendered the form.
- **There is no development auth bypass, and there should not be one again.** `DEV_SKIP_AUTH` and
  `lib/auth/dev-bypass.ts` were removed before launch; `/admin` needs a real session in every
  environment. Local development therefore needs a working `ADMIN_PASSWORD_HASH` and `SESSION_SECRET`
  — which is the right trade, because development points at the *live* Neon DB and R2 bucket.
- **Every new query over `Photo` or `Video` needs `draft: false`** unless it is meant to see unpublished
  uploads. Prisma has no default scope, so nothing adds it for you.
- **Escape every literal `$` in `.env` as `\$`.** Next expands `$VAR` when it loads the file, which silently
  blanks part of a bcrypt hash. Quoting does not help.
- **Env is validated in slices** (`lib/env.ts`): `authEnv()` and `storageEnv()` are memoised and parsed
  lazily, so a half-configured environment only fails where it is actually missing something. Both are
  server-only — never import them from a client component.
- **Schema changes are not carried by a merge.** Production is `main`; work reaches it by PR from
  `feature/*`. There is no migration history — `db:push` is the only path — so merging promotes code, not
  schema. Push the schema to production *before* merging the code that needs it, and keep the change
  additive so the deployed code survives the gap. Preview deployments share production's data,
  and each has its own `next/image` cache, which is what puts the Hobby tier's transformation limit at risk.
- Comments here explain *why*, not what, and are dense. Match that register when editing.

## Docs

There is no `docs/` folder, on purpose: the old one drifted from the code. This file and `README.md` are the
only documentation, so correct them in the change that makes them wrong, and put everything else in a comment
beside the code it describes. **Never write an unfixed security weakness into any tracked file** — this repo
is public. Raise it as a GitHub private security advisory, or fix it first.
