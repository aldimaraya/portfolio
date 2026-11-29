import { describe, it, expect } from 'vitest';
import { batchHref, parseBatch, photosInBatch, withoutBatch } from '@/lib/photo/batch-link';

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

describe('withoutBatch', () => {
  it('keeps the other parameters', () => {
    expect(withoutBatch('?batch=a,b&sort=random&seed=4')).toBe('?sort=random&seed=4');
    expect(withoutBatch('?batch=a')).toBe('');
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
