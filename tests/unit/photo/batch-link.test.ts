import { describe, it, expect } from 'vitest';
import { batchHref, MAX_BATCH_IDS, parseBatch, photosInBatch, withoutBatch } from '@/lib/photo/batch-link';
import { withoutOpenPhoto } from '@/lib/photo/lightbox-link';

describe('parseBatch', () => {
  it('reads comma-separated ids, deduplicated', () => {
    expect(parseBatch(new URLSearchParams('batch=a,b,,a, c'))).toEqual(['a', 'b', 'c']);
  });

  it('is empty without the parameter', () => {
    expect(parseBatch(new URLSearchParams('camera=Leica'))).toEqual([]);
  });
});

describe('batchHref', () => {
  it('round-trips through parseBatch', () => {
    const href = batchHref('https://idlabs.me', ['a', 'b']);
    expect(href).toBe('https://idlabs.me/stills?batch=a,b');
    expect(parseBatch(new URL(href).searchParams)).toEqual(['a', 'b']);
  });

  it('opens a photo in the batch', () => {
    const url = new URL(batchHref('https://idlabs.me', ['a', 'b'], 'b'));
    expect(url.searchParams.get('photo')).toBe('b');
    expect(parseBatch(url.searchParams)).toEqual(['a', 'b']);
  });
});

describe('batchHref cap', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

  it('carries a batch up to the cap', () => {
    expect(parseBatch(new URL(batchHref('https://x', ids(MAX_BATCH_IDS))).searchParams)).toHaveLength(MAX_BATCH_IDS);
  });

  it('falls back to the plain wall past it, still opening the photo', () => {
    expect(batchHref('https://x', ids(MAX_BATCH_IDS + 1))).toBe('https://x/stills');
    expect(batchHref('https://x', ids(MAX_BATCH_IDS + 1), 'p3')).toBe('https://x/stills?photo=p3');
  });
});

describe('withoutBatch', () => {
  it('keeps the other parameters', () => {
    expect(withoutBatch('?batch=a,b&sort=random&seed=4')).toBe('?sort=random&seed=4');
    expect(withoutBatch('?batch=a')).toBe('');
  });

  it('leaves commas readable when the wall rewrites the URL', () => {
    expect(withoutBatch('?batch=a,b&camera=X,Y')).toBe('?camera=X,Y');
    expect(withoutOpenPhoto('?batch=a,b&photo=a')).toBe('?batch=a,b');
  });
});

describe('photosInBatch', () => {
  const photos = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('narrows to the batch', () => {
    expect(photosInBatch(photos, ['c', 'a'])).toEqual([{ id: 'a' }, { id: 'c' }]);
  });

  it('is the whole wall without a batch', () => {
    expect(photosInBatch(photos, [])).toBe(photos);
  });

  it('falls back to the whole wall when nothing in the batch is left', () => {
    expect(photosInBatch(photos, ['gone'])).toBe(photos);
  });
});
