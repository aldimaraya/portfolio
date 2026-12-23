'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { HOME_INTRO, SITE_NAME } from '@/lib/site';
import portrait from './portrait.jpg';

/**
 * Whether the words have developed since the page was loaded. Module-level, like
 * useVisitSeed: coming back to `/` through the nav is not an arrival, and an
 * entrance that replays every time is a delay with decoration on it. Only ever
 * set in an effect, so the server always renders the animated version.
 */
let developed = false;

/**
 * The front door's greeting. On a wide screen the owner's portrait sits beside
 * it and the words come into focus one after another, like a print developing; a
 * phone gets the words alone, still, since everything above the first photograph
 * there is height taken from it.
 *
 * The motion is CSS on markup that is already in the HTML, so it starts with the
 * first paint rather than waiting for hydration, and nothing below waits for it.
 */
export function HomeIntro() {
  const [still, setStill] = useState(() => developed);
  const portraitRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    developed = true;
    // On a slow connection the entrance can be over before React is listening
    // for its end. Nothing running by now means it has played, or never will.
    if (portraitRef.current?.getAnimations().length === 0) setStill(true);
  }, []);

  return (
    <section
      aria-label="Introduction"
      data-still={still ? 'true' : undefined}
      // The portrait finishes last. Once it has, the entrance is switched off for
      // good: the CSS is behind a width query, and a window dragged to phone width
      // and back would otherwise blank the words and play it again.
      onAnimationEnd={(event) => {
        if (event.animationName === 'portrait-develop') setStill(true);
      }}
      className="home-intro flex items-center gap-9 pt-2 strip:pt-5"
    >
      {/* As tall as the words beside it, which is their line count times the line
          height: four lines of 2rem, then three, then three of 2.25rem. */}
      <span className="block size-[166px] min-[950px]:size-[125px] wall:size-[140px] shrink-0 rounded-full border border-gold/50 p-1.5 max-strip:hidden">
        <Image
          ref={portraitRef}
          src={portrait}
          alt={SITE_NAME}
          // Already cropped and sized for this one circle at 2×, so the optimiser
          // would spend a transformation to save nothing.
          unoptimized
          // Lazy, which is what keeps a phone — where it is display:none — from
          // downloading it.
          loading="lazy"
          className="home-portrait size-full rounded-full"
        />
      </span>
      <p className="font-journal text-2xl leading-snug text-pretty text-bone strip:text-balance strip:max-w-[26.5em] strip:text-[2rem] strip:leading-[1.3] wall:text-4xl wall:leading-[1.3]">
        {HOME_INTRO.split(' ').map((word, index) => (
          // The space sits outside the inline-block, where it can still break
          // the line and still be read.
          <span key={index}>
            {index > 0 ? ' ' : null}
            <span className="home-word" style={{ '--word': index } as React.CSSProperties}>
              {word}
            </span>
          </span>
        ))}
      </p>
    </section>
  );
}
