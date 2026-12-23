'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SpritePreview } from '@/components/motion/SpritePreview';
import { useGatedAsset } from '@/components/site/AssetGate';
import { formatDuration } from '@/lib/video/duration';
import { frameRatio } from '@/lib/video/frame';
import { frameCode } from '@/lib/video/roll';
import type { PlacedClip } from './ClipSample';

/**
 * The home page's clips on a wide screen: a length of film, the first clip at
 * size and the others stacked beside it. The perforations are what set this
 * section apart from the photographs above it, which are the same one-large,
 * several-small arrangement.
 *
 * The columns are the width at which a 16:9 lead ends level with two 16:9 frames
 * stacked beside it, captions included — solved once, because every frame is the
 * same shape:
 *
 *   9x/16 + C = 2(9s/16 + C) + G,  x + s + G = 100%
 *   →  x = ⅔·100% − ⅔G + (16/27)(C + G)
 *
 * With G = 1.25rem and C = 1.75rem that is 66.667% + 0.944rem. The caption's
 * height is fixed in CSS (h-5 under mt-2) so that C holds.
 *
 * Two clips have nothing to stack, so they share the strip evenly instead.
 */
const COLUMNS = 'minmax(0, calc(66.667% + 0.944rem)) minmax(0, 1fr)';
const PAIR_COLUMNS = 'repeat(2, minmax(0, 1fr))';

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
  const stacked = clips.length > 2;
  const columns = stacked ? COLUMNS : clips.length === 2 ? PAIR_COLUMNS : undefined;
  return (
    <div className={`rounded-[3px] bg-chip shadow-[0_6px_18px_rgba(0,0,0,0.5)] ${className}`}>
      <div aria-hidden className="film-perforations" />
      <ul
        className="grid gap-5 px-5"
        style={columns ? { gridTemplateColumns: columns } : undefined}
      >
        {clips.map((placed, position) => (
          <li
            key={placed.clip.id}
            className={position === 0 && stacked ? 'row-span-2' : undefined}
          >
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
