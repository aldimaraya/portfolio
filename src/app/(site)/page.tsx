import Link from 'next/link';
import { ClipSample } from '@/components/home/ClipSample';
import { HomeIntro } from '@/components/home/HomeIntro';
import { PhotoStrip } from '@/components/home/PhotoStrip';
import { PostCards } from '@/components/home/PostCards';
import { PostFeature } from '@/components/home/PostFeature';
import { SubscribeForm } from '@/components/newsletter/SubscribeForm';
import { DEFAULT_PREFERENCES } from '@/lib/newsletter/kinds';
import { AssetGate } from '@/components/site/AssetGate';
import { JsonLd } from '@/components/site/JsonLd';
import { db } from '@/lib/db';
import { loadSiteLinks } from '@/lib/links/load';
import { loadJournalEntries } from '@/lib/post/load';
import { toSettings } from '@/lib/photo/settings';
import { personSchema, websiteSchema } from '@/lib/schema';
import { SITE_NAME } from '@/lib/site';
import { CLIP_ORDER, loadRolls } from '@/lib/video/load-rolls';
import { groupIntoRolls } from '@/lib/video/roll';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  // The bare name, not the root layout's "%s — name" template: this is the page a
  // search for the name should land on, and its title should be just that.
  title: { absolute: SITE_NAME },
  alternates: { canonical: '/' },
};

/**
 * Every section's heading. The page's type steps down once per level — greeting,
 * section, lead title, smaller titles — so nothing inside a section is set larger
 * than the heading over it. On a wide screen 28 / 26 / 22 / 18px, on a phone
 * 24 / 20 / 18 / 16: change one here, in HomeIntro, PostFeature or PostCards and
 * check it against the others.
 */
const SECTION_TITLE =
  'text-xl leading-tight font-semibold tracking-tight uppercase strip:text-[1.625rem]';

const LATEST_POSTS = 3;
/**
 * A hairline above each section on a phone, where the gaps are tight and one
 * section's last cards ran straight into the next one's heading. A wide screen's
 * gap and larger headings say where one ends without it.
 */
const SECTION_RULE = 'max-strip:border-t max-strip:border-hairline max-strip:pt-7';
/** The space between sections; the same inside the gate and out. */
const SECTION_GAP = 'flex flex-col gap-16 max-strip:gap-9';
/** The widest strip's worth; narrower ones draw fewer (ClipFeature). */
const SAMPLE_CLIPS = 7;
/**
 * What the strip deals from: the newest this many, which today is the whole
 * library. PhotoStrip shuffles them and keeps only the few it draws. A
 * cap rather than every photo, because the whole pool is shipped in the page so
 * that the deal can happen in the browser, and a front door's payload should not
 * grow with the archive.
 */
const STRIP_POOL = 120;

/**
 * The front door: a little of everything, in the nav's own order so the page
 * reads as a preview of the tabs above it. The posts are the newest; the stills
 * and clips are dealt at random on every load (useVisitSeed), so a return visit
 * shows a different corner of the work. Statically rendered like the pages it
 * summarises, and revalidated by the same post, photo and video actions that
 * rebuild them — the shuffle runs in the browser rather than making this page
 * dynamic.
 *
 * Every section links on to the full surface it was cut from, and on a wide
 * screen each is the same arrangement: one thing at size on the left, a few more
 * around it, kept short enough that no one section takes over the page.
 */
export default async function HomePage() {
  const [links, posts, postCount, photos, photoCount, rolls, videos] = await Promise.all([
    loadSiteLinks(),
    db.blogPost.findMany({
      where: { draft: false },
      orderBy: { publishedAt: 'desc' },
      take: LATEST_POSTS,
      select: {
        id: true,
        slug: true,
        title: true,
        content: true,
        markdownContent: true,
        publishedAt: true,
      },
    }),
    db.blogPost.count({ where: { draft: false } }),
    db.photo.findMany({
      where: { draft: false },
      orderBy: { createdAt: 'desc' },
      take: STRIP_POOL,
      select: {
        id: true,
        imageUrl: true,
        width: true,
        height: true,
        title: true,
        location: true,
        camera: true,
        settings: true,
        avgHue: true,
        avgChroma: true,
        avgLightness: true,
        warmth: true,
        isMonochrome: true,
        takenAt: true,
      },
    }),
    // Counted apart from the pool, which stops at STRIP_POOL.
    db.photo.count({ where: { draft: false } }),
    loadRolls(),
    // Every clip: a clip's frame code is its place on its roll, so the rolls have
    // to be laid out in full before any can be quoted — and every one is in the
    // deal anyway.
    db.video.findMany({
      where: { draft: false },
      orderBy: [...CLIP_ORDER],
      select: {
        id: true,
        rollId: true,
        spriteUrl: true,
        posterImageUrl: true,
        spriteFrames: true,
        width: true,
        height: true,
        durationSeconds: true,
        title: true,
        description: true,
        createdAt: true,
      },
    }),
  ]);
  // Their covers and places, as the journal index draws them.
  const entries = await loadJournalEntries(posts);

  // Newest first, which is only what the prerendered HTML shows until the deal —
  // see ClipSample.
  const clips = groupIntoRolls(rolls, videos)
    .flatMap((roll) => roll.clips.map((clip, index) => ({ clip, index, letter: roll.letter })))
    .sort((a, b) => b.clip.createdAt.getTime() - a.clip.createdAt.getTime());

  const strip = photos.map((photo) => ({ ...photo, settings: toSettings(photo.settings) }));

  return (
    <main className={SECTION_GAP}>
      <JsonLd schema={websiteSchema()} />
      <JsonLd schema={personSchema(links)} />

      <HomeIntro />

      {/* One gate for both media sections, so the strip and the clips cascade in
          together once their images are in, the way the wall does — the intro
          and the journal are text and never wait. */}
      <AssetGate className={SECTION_GAP}>
        {strip.length > 0 ? (
          <section aria-labelledby="home-stills" className={SECTION_RULE}>
            <SectionHeading
              id="home-stills"
              title="Photos"
              count={`${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}`}
              href="/photos"
              more="The whole wall"
            />
            <PhotoStrip photos={strip} />
          </section>
        ) : null}

        {clips.length > 0 ? (
          <section aria-labelledby="home-motion" className={SECTION_RULE}>
            <SectionHeading
              id="home-motion"
              title="Films"
              count={`${videos.length} ${videos.length === 1 ? 'clip' : 'clips'}`}
              href="/films"
              more="Every roll"
            />
            <ClipSample clips={clips} count={SAMPLE_CLIPS} />
          </section>
        ) : null}
      </AssetGate>

      {posts.length > 0 ? (
        <section aria-labelledby="home-journal" className={SECTION_RULE}>
          <SectionHeading
            id="home-journal"
            title="Journal"
            count={`${postCount} ${postCount === 1 ? 'post' : 'posts'}`}
            href="/journal"
            more="All posts"
          />
          {/* Both trees are in the HTML and CSS picks one: nothing here is gated,
              so the hidden one costs only markup — its lazy covers are never
              fetched. */}
          <div className="max-strip:hidden">
            <PostFeature posts={entries} />
          </div>
          <div className="strip:hidden">
            <PostCards posts={entries} />
          </div>
        </section>
      ) : null}

      {/* No kinds to tick: a signup here gets everything, and every email carries
          the manage link to narrow it. The checkboxes made the front page's last
          section a form to fill in rather than one field and a button. */}
      <section
        aria-labelledby="home-newsletter"
        className="rounded-[3px] border border-hairline bg-film px-5 py-5 sm:px-8 sm:py-7"
      >
        <h2 id="home-newsletter" className={SECTION_TITLE}>
          Newsletter
        </h2>
        <p className="mt-1 mb-3.5 text-sm text-ash">I’ll email you when I post something new.</p>
        <div className="max-w-xl">
          <SubscribeForm inline fixedPrefs={DEFAULT_PREFERENCES} />
        </div>
      </section>
    </main>
  );
}

/** The motion page's heading row, with a way on to the full surface at its end. */
function SectionHeading({
  id,
  title,
  count,
  href,
  more,
}: {
  id: string;
  title: string;
  count?: string;
  href: string;
  more: string;
}) {
  return (
    <div className="mb-5 flex items-baseline gap-4 max-strip:gap-2.5">
      <h2 id={id} className={SECTION_TITLE}>
        {title}
      </h2>
      {count ? <span className="font-mono text-xs whitespace-nowrap text-ash max-[350px]:hidden">{count}</span> : null}
      <Link
        href={href}
        className="ml-auto font-mono text-xs tracking-[0.15em] whitespace-nowrap text-ash max-strip:tracking-[0.08em] uppercase transition hover:text-gold"
      >
        {more} →
      </Link>
    </div>
  );
}
