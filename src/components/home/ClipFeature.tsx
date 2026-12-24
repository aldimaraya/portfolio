'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SpritePreview } from '@/components/motion/SpritePreview';
import { useGatedAsset } from '@/components/site/AssetGate';
import { formatDuration } from '@/lib/video/duration';
import { frameRatio } from '@/lib/video/frame';
import { frameCode } from '@/lib/video/roll';
import type { PlacedClip } from './ClipSample';
import { useStripRoom } from './useStripRoom';

/**
 * The home page's clips on a wide screen: a length of film, the first clip at
 * size and the others in two rows beside it. The perforations are what set this
 * section apart from the photographs above it, which are the same one-large,
 * several-small arrangement.
 *
 * The block gains a column as the window widens, which is what holds the strip to
 * about one height. For k columns the lead's width is the one at which a 16:9
 * frame ends level with two stacked beside it, captions included — solved once
 * per k, because every frame is the same shape:
 *
 *   9x/16 + C = 2(9s/16 + C) + G,  x + k(s + G) = 100%
 *   →  x = (2·(100% − kG) + k·(16/9)(C + G)) / (k + 2)
 *
 * with G = 1.25rem and C = 1.75rem. The caption's height is fixed in CSS (h-5
 * under mt-2) so that C holds.
 *
 * Two clips have nothing to stack, so they share the strip evenly instead.
 */
const ONE = 'grid-cols-[minmax(0,calc(66.667%+0.944rem))_minmax(0,1fr)]';
const TWO = 'min-[950px]:grid-cols-[minmax(0,calc(50%+1.417rem))_repeat(2,minmax(0,1fr))]';
const THREE = 'wall:grid-cols-[minmax(0,calc(40%+1.7rem))_repeat(3,minmax(0,1fr))]';

function columnsFor(count: number): string {
  if (count < 3) return count === 2 ? 'grid-cols-2' : '';
  return [ONE, count >= 5 ? TWO : '', count >= 7 ? THREE : ''].join(' ');
}

/** The most the strip can use: a lead and whole columns of two, so an even number leaves one out. */
function usable(count: number): number {
  return count > 2 && count % 2 === 0 ? count - 1 : count;
}

/** Until useStripRoom answers, keeps a clip off the strip where there is no column for it. */
function placeFor(position: number, count: number): string {
  if (count < 3) return '';
  if (position === 0) return 'row-span-2';
  if (position < 3) return '';
  return position < 5 ? 'max-[950px]:hidden' : 'max-wall:hidden';
}

export function ClipFeature({
  clips,
  eager,
  className = '',
}: {
  clips: PlacedClip[];
  /** Fetch the posters at once — see ClipSample. */
  eager: boolean;
  className?: string;
}) {
  const count = usable(clips.length);
  const room = useStripRoom() ?? count;
  return (
    <div className={`rounded-[3px] bg-chip shadow-[0_6px_18px_rgba(0,0,0,0.5)] ${className}`}>
      <div aria-hidden className="film-perforations" />
      <ul className={`grid gap-5 px-5 ${columnsFor(count)}`}>
        {clips.slice(0, Math.min(count, room)).map((placed, position) => (
          <li key={placed.clip.id} className={placeFor(position, count)}>
            <FeatureClip {...placed} position={position} eager={eager} />
          </li>
        ))}
      </ul>
      <div aria-hidden className="film-perforations" />
    </div>
  );
}

/** One frame. Hover and focus run its preview exactly as a roll's row does — see ClipRow. */
function FeatureClip({
  clip,
  index,
  letter,
  position,
  eager,
}: PlacedClip & { position: number; eager: boolean }) {
  const [previewing, setPreviewing] = useState(false);
  const onSettled = useGatedAsset();
  const runtime = formatDuration(clip.durationSeconds);
  return (
    <Link
      href={`/films/${clip.id}`}
      className="stagger-in group block focus-visible:outline-none"
      style={{ '--stagger': `${position * 45}ms` } as React.CSSProperties}
      onClick={() => setPreviewing(false)}
      onMouseEnter={() => setPreviewing(true)}
      onMouseLeave={() => setPreviewing(false)}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) setPreviewing(true);
      }}
      onBlur={() => setPreviewing(false)}
    >
      <SpritePreview
        spriteUrl={clip.spriteUrl}
        posterUrl={clip.posterImageUrl}
        frames={clip.spriteFrames}
        clipRatio={frameRatio(clip)}
        active={previewing}
        // Decorative: the title under it names the link.
        alt=""
        onSettled={onSettled}
        eager={eager}
        boxStyle={{ width: '100%', aspectRatio: '16 / 9' }}
        className="rounded-xs border border-goldline transition-colors group-hover:border-gold group-focus-visible:border-gold"
      />
      <span
        className={`mt-2 flex h-5 items-baseline gap-3 leading-5 ${position === 0 ? 'text-sm' : 'text-xs'}`}
      >
        <span className="shrink-0 font-mono text-[0.7rem] tracking-[0.08em] text-gold">
          {frameCode(index, letter)}
        </span>
        <span className="min-w-0 flex-1 truncate font-bold tracking-[0.04em] uppercase">
          {clip.title}
        </span>
        {runtime ? (
          <span className="shrink-0 font-mono text-[0.7rem] tracking-[0.08em] text-ash tabular-nums">
            {runtime}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
