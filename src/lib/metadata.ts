import type { Metadata } from 'next';
import { SITE_NAME, SITE_TAGLINE } from '@/lib/site';

type OpenGraph = NonNullable<Metadata['openGraph']>;

const SITE_CARD = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  type: 'image/png',
  alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
};

/**
 * A public page's metadata: its title, description, canonical URL and the Open
 * Graph card that matches them.
 *
 * Next merges metadata one top-level key at a time, so a page's `openGraph`
 * replaces the root layout's whole object rather than extending it. That broke
 * both ways. A page that set its own card lost `og:site_name`. A page that set
 * none inherited the home page's, so /photos shared as "Aldi Maraya — My life,
 * documented" at the home URL. Every public page builds its card here instead,
 * so each one is complete and describes that page.
 *
 * The title stays bare in the card (no "— Aldi Maraya"): `og:site_name` carries
 * the name, and a preview shows both.
 *
 * The site card (app/opengraph-image.tsx) is named here as the default image
 * because Next only adds it to a page that sets no openGraph of its own. A page
 * with a picture of its own (a post's cover, a clip's poster) passes `images`,
 * which replaces it. The size and alt repeat that file's exports, which cannot
 * be imported from it: it is a route, not a module.
 */
export function pageMetadata({
  title,
  description,
  path,
  openGraph,
}: {
  title: string;
  description?: string;
  /** Site-relative, resolved against metadataBase. */
  path: string;
  /** What this page adds to the card: an article's dates, a clip's poster. */
  openGraph?: Partial<OpenGraph>;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description,
      url: path,
      images: [SITE_CARD],
      ...openGraph,
    } as OpenGraph,
  };
}
