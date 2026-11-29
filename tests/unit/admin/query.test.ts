import { describe, expect, it } from 'vitest';
import { first, withQuery } from '@/lib/admin/query';

const at = (search: string, hash = '') => ({ pathname: '/admin/photos', search, hash });

describe('first', () => {
  it('takes the first of a repeated key', () => {
    expect(first(['a', 'b'])).toBe('a');
    expect(first('a')).toBe('a');
    expect(first(undefined)).toBeUndefined();
  });
});

describe('withQuery', () => {
  it('sets and removes entries, keeping parameters it was not given', () => {
    expect(withQuery(at('?return=%2Fstills&photo=a'), { photo: 'b', q: null })).toBe('/admin/photos?return=%2Fstills&photo=b');
    expect(withQuery(at('?photo=a'), { photo: null })).toBe('/admin/photos');
  });

  it('keeps the hash', () => {
    expect(withQuery(at('', '#new-roll'), { clip: 'c' })).toBe('/admin/photos?clip=c#new-roll');
  });

  it('returns the same URL when nothing changes, so the caller can skip the navigation', () => {
    expect(withQuery(at('?filter=undated&photo=a'), { filter: 'undated', photo: 'a' })).toBe('/admin/photos?filter=undated&photo=a');
  });
});
