import { Suspense } from 'react';
import { db } from '@/lib/db';
import { DEFAULT_SORT, sortPhotosForWall } from '@/lib/color/sort';
import { StillsGallery } from '@/components/stills/StillsGallery';
import { PageHold } from '@/components/site/PageHold';
import { toSettings } from '@/lib/photo/settings';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/metadata';

// The wall's filters live in the query string and are read on the client, so
// every ?camera= combination is a URL a crawler can reach. All of them are the
// same page and canonicalise to the bare one.
export const metadata: Metadata = pageMetadata({
  title: 'Photos',
  description: 'A wall of still photography by Aldi Maraya, arranged by colour rather than by date.',
  path: '/photos',
});

/**
 * Statically rendered and revalidated by the photo actions, so a visitor is
 * served the wall from the CDN rather than waiting on Postgres.
 *
 * The page reads no `searchParams` on purpose: a page that reads them is dynamic
 * by definition. Filtering moved into StillsGallery, which reads the URL on the
 * client — and can, because the wall already needs every photo to pack its rows.
 */
export default async function StillsPage() {
  const photos = await db.photo.findMany({
    where: { draft: false },
    // Colour decides the wall order below, but the query still needs one of its
    // own: without it Postgres may return rows in a different order between
    // renders, and photos that tie on hue would shuffle for no visible reason.
    orderBy: { createdAt: 'desc' },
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
      tags: { select: { tag: { select: { name: true } } } },
    },
  });

  // The static HTML is built in the default order; StillsGallery re-sorts from
  // the URL on hydration if the visitor asked for something else.
  const wall = sortPhotosForWall(photos, DEFAULT_SORT).map((photo) => ({
    id: photo.id,
    imageUrl: photo.imageUrl,
    width: photo.width,
    height: photo.height,
    title: photo.title,
    location: photo.location,
    camera: photo.camera,
    // The Json column is untyped at the DB boundary — coerce it here.
    settings: toSettings(photo.settings),
    // Already selected for the wall order; the frame reuses them for its
    // load-time placeholder colour.
    avgHue: photo.avgHue,
    avgChroma: photo.avgChroma,
    avgLightness: photo.avgLightness,
    warmth: photo.warmth,
    isMonochrome: photo.isMonochrome,
    takenAt: photo.takenAt,
    tags: photo.tags.map((entry) => entry.tag.name),
  }));

  return (
    <main>
      {/* The wall has no visible title — the header's tab says where you are —
          so its heading is for search engines and screen readers only. */}
      <h1 className="sr-only">Photos</h1>
      {/* useSearchParams needs a Suspense boundary to prerender around: the
          static HTML is built without a query string, and the client fills in
          the filtered view on hydration. The fallback keeps the progress bar
          running until the wall, and its own asset gate, have mounted. */}
      <Suspense fallback={<PageHold />}>
        <StillsGallery photos={wall} />
      </Suspense>
    </main>
  );
}
