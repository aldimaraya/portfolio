import { normalizePlace } from '@/lib/geo/place';
import type { Block } from './content';
import { isPostTopic, POST_TOPICS, type PostTopic } from './topics';

/**
 * The journal index's contents column — Topics, Places, Archive — and the
 * filter it sets. Pure, so the counting and the URL shape are tested; the page
 * reads the rows and JournalIndex does the rest in the browser.
 *
 * One filter at a time, unlike the photo wall's: the column is a table of
 * contents, where picking a shelf replaces the last one, not a set of facets
 * that narrow each other. It lives in the query string so a shelf is a link.
 */

/** One row of the index, serialisable so it can cross into the client component. */
export interface JournalEntry {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  /** ISO string: a Date does not survive the trip to a client component intact. */
  publishedAt: string;
  topics: PostTopic[];
  /** Where its photos were taken, in the order the post reaches them. */
  places: string[];
  cover: { url: string; width: number; height: number } | null;
}

export type JournalFilter =
  | { kind: 'topic'; value: PostTopic }
  | { kind: 'place'; value: string }
  | { kind: 'month'; value: string };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * The filter in a query string, or null for all entries. Anything that does not
 * parse — an old topic, a hand-typed month — is ignored rather than showing an
 * empty page, so a stale shared link still lands on the journal.
 */
export function parseJournalFilter(params: URLSearchParams): JournalFilter | null {
  const topic = params.get('topic');
  if (isPostTopic(topic)) return { kind: 'topic', value: topic };
  const place = normalizePlace(params.get('place'));
  if (place) return { kind: 'place', value: place };
  const month = params.get('month');
  if (month && MONTH.test(month)) return { kind: 'month', value: month };
  return null;
}

export function journalHref(filter: JournalFilter | null): string {
  if (!filter) return '/journal';
  return `/journal?${new URLSearchParams({ [filter.kind]: filter.value })}`;
}

export function sameFilter(a: JournalFilter | null, b: JournalFilter | null): boolean {
  return a?.kind === b?.kind && a?.value === b?.value;
}

/** The UTC month a post was published in — UTC as everywhere dates are shown (lib/post/date.ts). */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthLabel(key: string): string {
  const [, year, month] = MONTH.exec(key) ?? [];
  if (!year) return key;
  return new Date(Date.UTC(Number(year), Number(month) - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function matchesFilter(entry: JournalEntry, filter: JournalFilter | null): boolean {
  if (!filter) return true;
  switch (filter.kind) {
    case 'topic':
      return entry.topics.includes(filter.value);
    case 'place':
      return entry.places.includes(filter.value);
    case 'month':
      return monthKey(entry.publishedAt) === filter.value;
  }
}

export interface JournalContents {
  total: number;
  topics: { slug: PostTopic; label: string; count: number }[];
  places: { name: string; count: number }[];
  months: { key: string; label: string; count: number }[];
}

/**
 * What the column lists, with a count per line. A topic or place with no posts
 * is left out rather than listed at zero: a line that leads to an empty page is
 * a dead link with extra steps. Topics keep their fixed order, places read
 * alphabetically, and the archive runs newest first like the entries.
 */
export function journalContents(entries: JournalEntry[]): JournalContents {
  const topicCounts = new Map<string, number>();
  const placeCounts = new Map<string, number>();
  const monthCounts = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);

  for (const entry of entries) {
    for (const topic of entry.topics) bump(topicCounts, topic);
    for (const place of new Set(entry.places)) bump(placeCounts, place);
    bump(monthCounts, monthKey(entry.publishedAt));
  }

  return {
    total: entries.length,
    topics: POST_TOPICS.filter((topic) => topicCounts.has(topic.slug)).map((topic) => ({
      slug: topic.slug,
      label: topic.label,
      count: topicCounts.get(topic.slug) ?? 0,
    })),
    places: [...placeCounts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    months: [...monthCounts]
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
      .map(([key, count]) => ({ key, label: monthLabel(key), count })),
  };
}

/**
 * The places a post's own photos were taken, once each, in the order the post
 * shows them — the route, for a trip. Only photos placed in a block count: one
 * waiting in the editor's tray is not part of the post a reader sees. Stills
 * off the wall carry a free-text location rather than a looked-up place, so
 * they are left out instead of mixing two vocabularies in one list.
 */
export function postPlaces(blocks: Block[], placeById: ReadonlyMap<string, string | null>): string[] {
  const places = new Set<string>();
  for (const block of blocks) {
    if (block.type !== 'photos') continue;
    for (const ref of block.items) {
      if (ref.kind !== 'journal') continue;
      const place = normalizePlace(placeById.get(ref.id));
      if (place) places.add(place);
    }
  }
  return [...places];
}
