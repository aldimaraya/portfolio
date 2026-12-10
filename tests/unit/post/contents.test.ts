import { describe, expect, it } from 'vitest';
import {
  journalContents,
  journalHref,
  matchesFilter,
  monthLabel,
  parseJournalFilter,
  postLocation,
  sameFilter,
  type JournalEntry,
} from '@/lib/post/contents';

function entry(over: Partial<JournalEntry>): JournalEntry {
  return {
    id: 'p',
    slug: 'p',
    title: 'P',
    excerpt: '',
    publishedAt: '2026-08-04T10:00:00.000Z',
    topics: [],
    location: null,
    cover: null,
    ...over,
  };
}

describe('parseJournalFilter', () => {
  const parse = (query: string) => parseJournalFilter(new URLSearchParams(query));

  it('reads a topic, a place and a month', () => {
    expect(parse('topic=film-photography')).toEqual({ kind: 'topic', value: 'film-photography' });
    expect(parse('topic=Film%20Photography')).toEqual({ kind: 'topic', value: 'film-photography' });
    expect(parse('place=Hong%20Kong')).toEqual({ kind: 'place', value: 'Hong Kong' });
    expect(parse('month=2026-08')).toEqual({ kind: 'month', value: '2026-08' });
  });

  it('ignores what does not parse, so a stale link still lands on the journal', () => {
    expect(parse('topic=%20--%20')).toBeNull();
    expect(parse('month=2026-13')).toBeNull();
    expect(parse('month=August')).toBeNull();
    expect(parse('place=%20%20')).toBeNull();
    expect(parse('')).toBeNull();
  });

  it('takes one filter, topic first, when a link carries several', () => {
    expect(parse('month=2026-08&topic=notes')).toEqual({ kind: 'topic', value: 'notes' });
  });

  it('round-trips through journalHref', () => {
    const filter = { kind: 'place', value: 'Joshua Tree' } as const;
    const href = journalHref(filter);
    expect(href).toBe('/journal?place=Joshua+Tree');
    expect(parseJournalFilter(new URLSearchParams(href.split('?')[1]))).toEqual(filter);
    expect(journalHref(null)).toBe('/journal');
  });
});

describe('matchesFilter', () => {
  const post = entry({ topics: ['Travel', 'Gear & technique'], location: 'Hong Kong', publishedAt: '2026-11-17T09:00:00.000Z' });

  it('matches every entry with no filter', () => {
    expect(matchesFilter(post, null)).toBe(true);
  });

  it('matches by topic, place and UTC month', () => {
    expect(matchesFilter(post, { kind: 'topic', value: 'travel' })).toBe(true);
    expect(matchesFilter(post, { kind: 'topic', value: 'gear-technique' })).toBe(true);
    expect(matchesFilter(post, { kind: 'topic', value: 'cooking' })).toBe(false);
    expect(matchesFilter(post, { kind: 'place', value: 'Kyoto' })).toBe(false);
    expect(matchesFilter(post, { kind: 'place', value: 'hong kong' })).toBe(true);
    expect(matchesFilter(post, { kind: 'place', value: 'Hong Kong' })).toBe(true);
    expect(matchesFilter(post, { kind: 'month', value: '2026-11' })).toBe(true);
    expect(matchesFilter(post, { kind: 'month', value: '2026-10' })).toBe(false);
  });

  it('files a post published late on the last day of a month by its UTC date', () => {
    const late = entry({ publishedAt: '2026-08-31T23:30:00.000Z' });
    expect(matchesFilter(late, { kind: 'month', value: '2026-08' })).toBe(true);
  });
});

describe('journalContents', () => {
  const entries = [
    entry({ id: 'a', topics: ['Gear & technique'], publishedAt: '2026-12-10T00:00:00.000Z' }),
    entry({ id: 'b', topics: ['Travel'], location: 'Hong Kong', publishedAt: '2026-11-17T00:00:00.000Z' }),
    entry({ id: 'c', topics: ['travel', 'Books'], location: 'Joshua Tree', publishedAt: '2026-08-04T00:00:00.000Z' }),
    entry({ id: 'd', topics: [], publishedAt: '2026-08-01T00:00:00.000Z' }),
  ];
  const contents = journalContents(entries);

  it('counts the whole journal', () => {
    expect(contents.total).toBe(4);
  });

  it('lists topics alphabetically, one line per slug under the newest spelling', () => {
    expect(contents.topics).toEqual([
      { slug: 'books', label: 'Books', count: 1 },
      { slug: 'gear-technique', label: 'Gear & technique', count: 1 },
      { slug: 'travel', label: 'Travel', count: 2 },
    ]);
  });

  it('lists only the posts that have a location, alphabetically', () => {
    expect(contents.places).toEqual([
      { name: 'Hong Kong', count: 1 },
      { name: 'Joshua Tree', count: 1 },
    ]);
  });

  it('runs the archive newest first', () => {
    expect(contents.months).toEqual([
      { key: '2026-12', label: 'December 2026', count: 1 },
      { key: '2026-11', label: 'November 2026', count: 1 },
      { key: '2026-08', label: 'August 2026', count: 2 },
    ]);
  });
});

describe('journalContents places', () => {
  it('lists two spellings of one place once, under the newest', () => {
    const contents = journalContents([
      entry({ id: 'new', location: 'Kyoto' }),
      entry({ id: 'old', location: 'kyoto' }),
    ]);
    expect(contents.places).toEqual([{ name: 'Kyoto', count: 2 }]);
  });
});

describe('postLocation', () => {
  it('tidies what was typed, and has nothing for blank or missing', () => {
    expect(postLocation('  Hong   Kong ')).toBe('Hong Kong');
    expect(postLocation('   ')).toBeNull();
    expect(postLocation(undefined)).toBeNull();
  });
});

describe('small helpers', () => {
  it('compares filters by kind and value', () => {
    expect(sameFilter(null, null)).toBe(true);
    expect(sameFilter({ kind: 'topic', value: 'travel' }, { kind: 'topic', value: 'travel' })).toBe(true);
    expect(sameFilter({ kind: 'topic', value: 'travel' }, null)).toBe(false);
  });

  it('labels a month in words', () => {
    expect(monthLabel('2026-01')).toBe('January 2026');
  });
});
