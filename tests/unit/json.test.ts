import { describe, expect, it } from 'vitest';
import { sameJson } from '@/lib/json';

describe('sameJson', () => {
  // jsonb hands a body back with its keys reordered; that is not an edit.
  it('ignores key order, at any depth', () => {
    expect(sameJson({ a: 1, b: { c: [1, { d: 2, e: 3 }] } }, { b: { c: [1, { e: 3, d: 2 }] }, a: 1 })).toBe(true);
  });

  it('treats an undefined property as absent, as JSON does', () => {
    expect(sameJson({ a: 1, topics: undefined }, { a: 1 })).toBe(true);
  });

  it('still sees a changed value or a reordered array', () => {
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameJson([1, 2], [2, 1])).toBe(false);
    expect(sameJson({ a: 1 }, { a: 1, b: null })).toBe(false);
  });
});
