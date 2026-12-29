import { describe, it, expect } from 'vitest';
import { staleSignupCutoff, UNCONFIRMED_TTL_MS } from '@/lib/newsletter/schedule';

describe('staleSignupCutoff', () => {
  it('is one TTL before now, so a signup exactly a week old has just expired', () => {
    const now = new Date('2026-12-29T12:00:00Z');
    expect(now.getTime() - staleSignupCutoff(now).getTime()).toBe(UNCONFIRMED_TTL_MS);
  });
});
