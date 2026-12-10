import { describe, expect, it } from 'vitest';
import type { Block } from '@/lib/post/content';
import {
  journalContents,
  journalHref,
  matchesFilter,
  monthLabel,
  parseJournalFilter,
  postPlaces,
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
    places: [],
    cover: null,
    ...over,
  };
}

describe('parseJournalFilter', () => {
  const parse = (query: string) => parseJournalFilter(new URLSearchParams(query));

  it('reads a topic, a place and a month', () => {
    expect(parse('topic=travel')).toEqual({ kind: 'topic', value: 'travel' });
    expect(parse('place=Hong%20Kong')).toEqual({ kind: 'place', value: 'Hong Kong' });
    expect(parse('month=2026-08')).toEqual({ kind: 'month', value: '2026-08' });
  });

  it('ignores what does not parse, so a stale link still lands on the journal', () => {
    expect(parse('topic=food')).toBeNull();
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
  const post = entry({ topics: ['travel'], places: ['Hong Kong'], publishedAt: '2026-11-17T09:00:00.000Z' });

  it('matches every entry with no filter', () => {
    expect(matchesFilter(post, null)).toBe(true);
  });

  it('matches by topic, place and UTC month', () => {
    expect(matchesFilter(post, { kind: 'topic', value: 'travel' })).toBe(true);
    expect(matchesFilter(post, { kind: 'topic', value: 'gear' })).toBe(false);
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
    entry({ id: 'a', topics: ['gear'], publishedAt: '2026-12-10T00:00:00.000Z' }),
    entry({ id: 'b', topics: ['travel'], places: ['Hong Kong'], publishedAt: '2026-11-17T00:00:00.000Z' }),
    entry({ id: 'c', topics: ['travel', 'gear'], places: ['Joshua Tree'], publishedAt: '2026-08-04T00:00:00.000Z' }),
    entry({ id: 'd', topics: [], publishedAt: '2026-08-01T00:00:00.000Z' }),
  ];
  const contents = journalContents(entries);

  it('counts the whole journal', () => {
    expect(contents.total).toBe(4);
  });

  it('lists topics in their fixed order and leaves out an empty one', () => {
    expect(contents.topics).toEqual([
      { slug: 'travel', label: 'Travel', count: 2 },
      { slug: 'gear', label: 'Gear & technique', count: 2 },
    ]);
  });

  it('lists places alphabetically', () => {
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

  it('counts a post once per place even if its list repeats one', () => {
    expect(journalContents([entry({ places: ['Kyoto', 'Kyoto'] })]).places).toEqual([{ name: 'Kyoto', count: 1 }]);
  });
});

describe('postPlaces', () => {
  const photos = (...ids: string[]): Block => ({
    id: ids.join(''),
    type: 'photos',
    layout: 'single',
    items: ids.map((id) => ({ kind: 'journal' as const, id })),
  } as unknown as Block);

  it('names each place once, in the order the post reaches it', () => {
    const blocks = [photos('1', '2'), photos('3', '4')];
    const places = new Map([
      ['1', 'Kyoto'],
      ['2', 'Nara'],
      ['3', 'Kyoto'],
      ['4', null],
    ]);
    expect(postPlaces(blocks, places)).toEqual(['Kyoto', 'Nara']);
  });

  it('ignores photos it has no place for and blocks that hold no photos', () => {
    const blocks: Block[] = [{ id: 'd', type: 'divider' } as Block, photos('9')];
    expect(postPlaces(blocks, new Map())).toEqual([]);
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
