import { describe, expect, it } from 'vitest';
import { autoLayout, wallClockAsUtc } from '@/lib/post/tray';

describe('wallClockAsUtc', () => {
  it('keeps the numbers the camera recorded, whatever the zone', () => {
    // 23:30 local on the 14th — still the 14th, even where that is the 15th in UTC.
    const local = new Date(2026, 2, 14, 23, 30, 5);
    expect(wallClockAsUtc(local).toISOString()).toBe('2026-03-14T23:30:05.000Z');
  });
});

describe('autoLayout', () => {
  it('starts one photo alone, up to three in a row, and more in a grid', () => {
    expect([1, 2, 3, 4, 9].map(autoLayout)).toEqual(['stacked', 'row', 'row', 'grid', 'grid']);
  });
});
