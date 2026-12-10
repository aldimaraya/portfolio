import { describe, expect, it } from 'vitest';
import { pageMetadata } from '@/lib/metadata';

describe('pageMetadata', () => {
  // Next replaces the root layout's openGraph wholesale, so each page's card
  // must stand on its own: its own URL and title, and the site name.
  it('builds a complete card for the page, not the home page', () => {
    const metadata = pageMetadata({ title: 'Photos', description: 'A wall.', path: '/photos' });
    expect(metadata.alternates).toEqual({ canonical: '/photos' });
    expect(metadata.openGraph).toMatchObject({
      siteName: 'Aldi Maraya',
      title: 'Photos',
      description: 'A wall.',
      url: '/photos',
      type: 'website',
    });
  });

  // Next adds the file-based site card only to pages that set no openGraph.
  it('falls back to the site card, and a page image replaces it', () => {
    const plain = pageMetadata({ title: 'Photos', path: '/photos' }).openGraph as { images: { url: string }[] };
    expect(plain.images).toEqual([expect.objectContaining({ url: '/opengraph-image', width: 1200, height: 630 })]);

    const own = pageMetadata({ title: 'Post', path: '/journal/p', openGraph: { images: [{ url: 'https://cdn.test/c.jpg' }] } })
      .openGraph as { images: { url: string }[] };
    expect(own.images).toEqual([{ url: 'https://cdn.test/c.jpg' }]);
  });

  it('lets a page add to the card and change its type', () => {
    const metadata = pageMetadata({
      title: 'A post',
      path: '/journal/a-post',
      openGraph: { type: 'article', publishedTime: '2026-01-02T00:00:00.000Z' },
    });
    expect(metadata.openGraph).toMatchObject({
      type: 'article',
      publishedTime: '2026-01-02T00:00:00.000Z',
      siteName: 'Aldi Maraya',
      url: '/journal/a-post',
    });
  });
});
