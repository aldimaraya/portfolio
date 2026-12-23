'use client';

import Link from 'next/link';
import { THEATER_HASH } from '@/components/motion/ClipStage';
import { useGatedAsset } from '@/components/site/AssetGate';
import { formatDuration } from '@/lib/video/duration';
import type { PlacedClip } from './ClipSample';

/**
 * The home page's clips on a phone: posters rather than rows. At a phone's width
 * a roll row is a 72px thumbnail beside a truncated title and a line of
 * description cut off after three words — a list to read, where the photos above
 * it are pictures to look at. Here the first clip runs the full width and the
 * next two share a row, each its poster and nothing but a title and a running
 * time under it.
 *
 * Every poster is cropped to one 16:9 box, as the photo grid crops to 4:5, so
 * the cards stand level; a portrait clip shows its middle. Posters only — a phone
 * never hovers, so the sprite sheet would never be asked for anyway. A card opens
 * its clip in theater mode.
 */
export function ClipCards({ clips }: { clips: PlacedClip[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3.5">
      {clips.map(({ clip }, index) => (
        <li key={clip.id} className={index === 0 ? 'col-span-2' : undefined}>
          <ClipCard clip={clip} lead={index === 0} index={index} />
        </li>
      ))}
    </ul>
  );
}

function ClipCard({
  clip,
  lead,
  index,
}: {
  clip: PlacedClip['clip'];
  lead: boolean;
  index: number;
}) {
  const onSettled = useGatedAsset();
  const runtime = formatDuration(clip.durationSeconds);
  return (
    <Link
      // Straight into theater: these cards are only drawn on a phone, where the
      // clip page's inline player is a strip under the header.
      href={`/films/${clip.id}${THEATER_HASH}`}
      className="stagger-in group block"
      style={{ '--stagger': `${index * 45}ms` } as React.CSSProperties}
    >
      <span className="relative block aspect-video overflow-hidden rounded-xs border border-goldline bg-frame transition-colors group-hover:border-gold group-focus-visible:border-gold">
        {/* Plain <img>: video assets are served straight from R2 — see SpritePreview. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          // A poster already in the cache can finish before hydration attaches
          // onLoad, and would then never report to the gate.
          ref={(node) => {
            if (node?.complete) onSettled();
          }}
          src={clip.posterImageUrl}
          // Decorative: the title under it names the link.
          alt=""
          onLoad={onSettled}
          onError={onSettled}
          loading={lead ? 'eager' : 'lazy'}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </span>
      <span className="mt-2 flex items-baseline gap-3">
        <span
          className={`min-w-0 flex-1 truncate font-bold tracking-[0.04em] uppercase ${lead ? 'text-sm' : 'text-xs'}`}
        >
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
