'use client';

import type { RollClip } from '@/components/motion/ClipRow';
import { useNarrow } from '@/components/site/useNarrow';
import { shuffle } from '@/lib/color/sort';
import { ClipCards } from './ClipCards';
import { ClipFeature } from './ClipFeature';
import { useVisitSeed } from './useVisitSeed';

/** What ClipCards lays out: one across, two under it. */
const PHONE_CLIPS = 3;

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
 * drawn as poster cards instead (ClipCards).
 *
 * The HTML cannot know which it is for, and the strip's own panel is not
 * something the gate hides. So until `narrow` is known, CSS keeps the strip off
 * a phone and holds the cards' height open in its place. The posters turn eager
 * only once the screen is known to be wide: the gate holds the photos too, and
 * would wait on a lazy poster below the fold until its cap — but an eager one is
 * fetched even inside display:none, which a phone would pay for.
 */
export function ClipSample({ clips, count }: { clips: PlacedClip[]; count: number }) {
  const seed = useVisitSeed();
  const narrow = useNarrow();
  const shown = (seed === null ? clips : shuffle(clips, seed)).slice(0, count);

  if (narrow) return <ClipCards clips={shown.slice(0, PHONE_CLIPS)} />;
  return (
    <>
      {narrow === null ? (
        // ClipCards' height: a full-width 16:9 frame, then a row of two at half
        // the width, plus captions and the gap.
        <div
          aria-hidden
          className={`strip:hidden ${shown.length > 1 ? 'pb-[calc(84.375%+65px)]' : 'pb-[calc(56.25%+28px)]'}`}
        />
      ) : null}
      <ClipFeature clips={shown} eager={narrow === false} className="max-strip:hidden" />
    </>
  );
}
