'use client';

import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GateLoader, useGatedAsset, useGateHold } from '@/components/site/AssetGate';
import { CARD_PADDING, Polaroid, type PolaroidPhoto } from '@/components/stills/Polaroid';
import { justifyRows } from '@/lib/photo/justify';
import { shuffle } from '@/lib/color/sort';
import { OPEN_PHOTO_PARAM } from '@/lib/photo/lightbox-link';
import { useVisitSeed } from './useVisitSeed';

/** Matches the row's gap-5, as the wall's own GAP does. */
const GAP = 20;

/** Shorter than the wall's frames: this is a glance, not the wall. */
const TARGET_HEIGHT = 220;

/**
 * Below this width the strip stops packing justified rows and deals a 2×2 grid
 * of identical cards instead. Packed at a phone's width, a frame came out 90 to
 * 170px wide, and its title wrapped to one, two or three lines depending on
 * which — so the cards in a row stood at different heights, and a long word ran
 * out of its card. A fixed crop and one-line captions make every card the same.
 */
const NARROW_BELOW = 800;
const NARROW_COUNT = 4;
/** 4:5 — portrait, as most of the library is, without cropping a landscape to a sliver. */
const NARROW_CROP = 4 / 5;

/** A frame to draw, with its size from the row packing — null in the phone grid. */
type Placed = { id: string; size: { width: number; height: number } | null };

/**
 * Below the image: the frame's bottom padding plus the two caption lines. Only
 * used to hold the strip's height open until it has been measured, so a guess a
 * few pixels out costs nothing but a small settle on hydration.
 */
const CAPTION_ALLOWANCE = 58;

/**
 * A fresh deal of stills on every load, as justified rows of the wall's own
 * polaroids — the same packing as /photos, cut off after the first row. On a
 * phone, a 2×2 grid instead (see NARROW_BELOW). Shuffled before packing rather
 * than after, so the row is justified around the photos actually shown. A row rather
 * than a fixed count: a row is complete at every width, where a fixed count
 * leaves a ragged end on one screen and an empty slot on another.
 *
 * Each frame opens that photo in the wall's lightbox rather than leading to a
 * page of its own; there is no per-photo page.
 *
 * Inside the home page's AssetGate: the frames hold their cascade until their
 * images are in, and the gate's loader sits over the strip meanwhile.
 */
export function PhotoStrip({ photos }: { photos: PolaroidPhoto[] }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(strip);
    return () => observer.disconnect();
  }, []);

  const narrow = width > 0 && width < NARROW_BELOW;

  const seed = useVisitSeed();

  const placed = useMemo((): Placed[] => {
    // Nothing until the seed is in too: a frame placed from the unshuffled order
    // would start fetching its image, and count into the gate, only to be
    // replaced a render later.
    if (width === 0 || seed === null) return [];
    if (narrow)
      return shuffle(photos, seed)
        .slice(0, NARROW_COUNT)
        .map((photo) => ({ id: photo.id, size: null }));
    const rows = justifyRows(
      shuffle(photos, seed).map((photo) => ({
        id: photo.id,
        ratio: photo.height > 0 ? photo.width / photo.height : 1,
      })),
      width,
      { targetHeight: TARGET_HEIGHT, gap: GAP, padding: CARD_PADDING },
    );
    // Only complete rows: the packing leaves the last one at the target height
    // rather than stretched, so a short final row would end ragged.
    const complete = rows.length > 1 ? rows.slice(0, -1) : rows;
    return (complete[0] ?? []).map(({ id, width, height }) => ({
      id,
      size: { width, height },
    }));
  }, [photos, width, narrow, seed]);

  const byId = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos]);

  // Until measured there are no frames to register, and a gate with nothing
  // registered would open on the spot.
  useGateHold(placed.length === 0);

  return (
    <div
      ref={stripRef}
      className={
        narrow ? 'relative grid grid-cols-2 gap-3.5' : 'relative flex flex-wrap items-start gap-5'
      }
      // Held open before measurement so the sections below do not jump up and
      // back down when the row arrives.
      style={{
        minHeight: placed.length === 0 ? TARGET_HEIGHT + CAPTION_ALLOWANCE : undefined,
      }}
    >
      <GateLoader />
      {placed.map((item, index) => {
        const photo = byId.get(item.id);
        if (!photo) return null;
        return <StripFrame key={item.id} photo={photo} size={item.size} index={index} />;
      })}
    </div>
  );
}

/** One frame, as its own component so it can count itself into the gate. */
function StripFrame({
  photo,
  size,
  index,
}: {
  photo: PolaroidPhoto;
  /** From the row packing; null in the phone grid, where the frame fills its cell. */
  size: { width: number; height: number } | null;
  index: number;
}) {
  const onSettled = useGatedAsset();
  return (
    <Link
      href={`/photos?${OPEN_PHOTO_PARAM}=${encodeURIComponent(photo.id)}`}
      className="stagger-in block"
      style={{ '--stagger': `${index * 45}ms` } as React.CSSProperties}
    >
      {size ? (
        <Polaroid
          photo={photo}
          height={size.height}
          width={size.width}
          priority={index < 3}
          onSettled={onSettled}
        />
      ) : (
        <Polaroid
          photo={photo}
          crop={NARROW_CROP}
          sizes="(max-width: 800px) 50vw, 400px"
          priority={index < 2}
          onSettled={onSettled}
        />
      )}
    </Link>
  );
}
