'use client';

import type { RollClip } from '@/components/motion/ClipRow';
import { useNarrow } from '@/components/site/useNarrow';
import { shuffle } from '@/lib/color/sort';
import { ClipCards } from './ClipCards';
import { ClipFeature } from './ClipFeature';
import { useVisitSeed } from './useVisitSeed';

export interface PlacedClip {
  clip: RollClip;
  /** Its place on its own roll, worked out on the server — see groupIntoRolls. */
  index: number;
  letter: string;
}

/**
 * A few clips dealt at random from every roll, as one length of film with the
 * first clip at size (ClipFeature).
 *
 * The prerendered HTML carries the first `count` in the order given, and the deal
 * replaces them straight after hydration. That swap is never seen: the frames
 * are all one shape, so nothing moves, and the enclosing AssetGate holds them at
 * opacity 0 until the posters actually shown are in. On a phone the same deal is
 * drawn as poster cards instead (ClipCards), swapped in behind the same gate.
 */
export function ClipSample({ clips, count }: { clips: PlacedClip[]; count: number }) {
  const seed = useVisitSeed();
  const narrow = useNarrow();
  const shown = (seed === null ? clips : shuffle(clips, seed)).slice(0, count);

  return narrow ? <ClipCards clips={shown} /> : <ClipFeature clips={shown} />;
}
