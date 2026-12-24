import { describe, expect, it } from 'vitest';
import { parseTimeZone, zoneDay, zoneMidnight } from '@/lib/admin/time-zone';

describe('parseTimeZone', () => {
  it('keeps a zone it knows', () => {
    expect(parseTimeZone('Asia/Jakarta')).toBe('Asia/Jakarta');
  });

  it('falls back to UTC for anything else, offsets included', () => {
    for (const value of [undefined, '', 'Mars/Olympus', '+07:00', "UTC'; --"]) {
      expect(parseTimeZone(value)).toBe('UTC');
    }
  });
});

describe('zoneDay', () => {
  it('is the date on the wall in that zone', () => {
    const at = new Date('2026-10-29T18:00:00Z');
    expect(zoneDay(at, 'Asia/Jakarta').toISOString()).toBe('2026-10-30T00:00:00.000Z');
    expect(zoneDay(at, 'America/New_York').toISOString()).toBe('2026-10-29T00:00:00.000Z');
  });
});

describe('zoneMidnight', () => {
  const midnight = (day: string, zone: string) => zoneMidnight(new Date(`${day}T00:00:00Z`), zone).toISOString();

  it('is the instant the day began there', () => {
    expect(midnight('2026-10-30', 'UTC')).toBe('2026-10-30T00:00:00.000Z');
    expect(midnight('2026-10-30', 'Asia/Jakarta')).toBe('2026-10-29T17:00:00.000Z');
    expect(midnight('2026-10-30', 'Asia/Kathmandu')).toBe('2026-10-29T18:15:00.000Z');
  });

  it('uses the offset in force at that midnight around a clock change', () => {
    // New York leaves daylight time at 2am on 1 November 2026; Sydney enters it on 4 October.
    expect(midnight('2026-11-01', 'America/New_York')).toBe('2026-11-01T04:00:00.000Z');
    expect(midnight('2026-11-02', 'America/New_York')).toBe('2026-11-02T05:00:00.000Z');
    expect(midnight('2026-10-04', 'Australia/Sydney')).toBe('2026-10-03T14:00:00.000Z');
    expect(midnight('2026-10-05', 'Australia/Sydney')).toBe('2026-10-04T13:00:00.000Z');
  });

  it('is the first moment of a day whose midnight the clocks skip', () => {
    expect(midnight('2026-09-06', 'America/Santiago')).toBe('2026-09-06T04:00:00.000Z');
    expect(midnight('2026-03-08', 'America/Havana')).toBe('2026-03-08T05:00:00.000Z');
  });
});
