import { normalizePlace, placeKey } from '@/lib/geo/place';
import type { CoverFocus } from './content';
import { topicSlug } from './topics';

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
  /** As typed (lib/post/topics.ts). */
  topics: string[];
  /** The post's own location, typed in the editor; most posts have none. */
  location: string | null;
  cover: { url: string; width: number; height: number; focus?: CoverFocus } | null;
}

export type JournalFilter =
  /** By slug, so one link survives a topic's spelling being tidied. */
  | { kind: 'topic'; value: string }
  | { kind: 'place'; value: string }
  | { kind: 'month'; value: string };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * The filter in a query string, or null for all entries. Anything that does not
 * parse — a hand-typed month — is ignored rather than showing an empty page, so
 * a mangled shared link still lands on the journal.
 */
export function parseJournalFilter(params: URLSearchParams): JournalFilter | null {
  const topic = topicSlug(params.get('topic') ?? '');
  if (topic) return { kind: 'topic', value: topic };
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
      return entry.topics.some((topic) => topicSlug(topic) === filter.value);
    case 'place':
      return entry.location !== null && placeKey(entry.location) === placeKey(filter.value);
    case 'month':
      return monthKey(entry.publishedAt) === filter.value;
  }
}

export interface JournalContents {
  total: number;
  topics: { slug: string; label: string; count: number }[];
  places: { name: string; count: number }[];
  months: { key: string; label: string; count: number }[];
}

const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' });

/**
 * What the column lists, with a count per line. A topic or place with no posts
 * is left out rather than listed at zero: a line that leads to an empty page is
 * a dead link with extra steps. Topics and places read alphabetically, as an
 * index does, and the archive runs newest first like the entries. A topic or
 * place spelled two ways across posts is one line, under the newest spelling.
 */
export function journalContents(entries: JournalEntry[]): JournalContents {
  const topics = new Map<string, { label: string; count: number }>();
  const places = new Map<string, { name: string; count: number }>();
  const monthCounts = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);

  for (const entry of entries) {
    for (const label of entry.topics) {
      const slug = topicSlug(label);
      const known = topics.get(slug);
      if (known) known.count += 1;
      else topics.set(slug, { label, count: 1 });
    }
    if (entry.location) {
      const key = placeKey(entry.location);
      const known = places.get(key);
      if (known) known.count += 1;
      else places.set(key, { name: entry.location, count: 1 });
    }
    bump(monthCounts, monthKey(entry.publishedAt));
  }

  return {
    total: entries.length,
    topics: [...topics].map(([slug, topic]) => ({ slug, ...topic })).sort((a, b) => byName(a.label, b.label)),
    places: [...places.values()].sort((a, b) => byName(a.name, b.name)),
    months: [...monthCounts]
      .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
      .map(([key, count]) => ({ key, label: monthLabel(key), count })),
  };
}

/** A post's location as stored: tidied, or null for none. */
export function postLocation(value: unknown): string | null {
  return normalizePlace(value);
}
