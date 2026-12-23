'use client';

import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GateLoader, useGatedAsset, useGateHold } from '@/components/site/AssetGate';
import { useNarrow } from '@/components/site/useNarrow';
import { CARD_PADDING, Polaroid, type PolaroidPhoto } from '@/components/stills/Polaroid';
import { FEATURE_SIDE_CROP, featureGrid } from '@/lib/photo/feature-grid';
import { PHONE_PORTRAIT_CROP, phoneGrid } from '@/lib/photo/phone-grid';
import { shuffle } from '@/lib/color/sort';
import { OPEN_PHOTO_PARAM } from '@/lib/photo/lightbox-link';
import { useVisitSeed } from './useVisitSeed';

/** gap-5, as on the wall. */
const GAP = 20;

/** The polaroid's two hairlines, which its CARD_PADDING leaves out. */
const CARD_BORDER = 2;

/**
 * What a cropped polaroid adds above and below its image: the frame's padding
 * (10 + 14), its hairlines, and the caption — a 10px gap, a 16px line, 2px, and
 * a 13px line. Both lines are held to one row each when cropping, so this is a
 * constant, and featureGrid needs it to end both sides on one line.
 */
const CARD_CHROME_Y = 67;

/**
 * The crop on a phone (useNarrow), which gets two rows of level cards instead
 * (lib/photo/phone-grid.ts). A fixed crop per row and one-line captions keep
 * every row level.
 */
const NARROW_CROP = PHONE_PORTRAIT_CROP;

/**
 * A fresh deal of stills on every load, as the wall's own polaroids: one
 * landscape at size with four portraits beside it, or two on a narrower window
 * (lib/photo/feature-grid.ts). On a phone, a grid of pairs and the odd
 * full-width landscape instead (see NARROW_CROP).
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

  const narrow = useNarrow();
  const seed = useVisitSeed();

  // Nothing until the seed is in: a frame placed from the unshuffled order would
  // start fetching its image, and count into the gate, only to be replaced a
  // render later.
  const dealt = useMemo(() => (seed === null ? null : shuffle(photos, seed)), [photos, seed]);
  const phone = useMemo(() => (dealt && narrow ? phoneGrid(dealt) : null), [dealt, narrow]);
  const feature = useMemo(
    () =>
      dealt && narrow === false && width > 0
        ? featureGrid(dealt, width, {
            gap: GAP,
            chromeX: CARD_PADDING + CARD_BORDER,
            chromeY: CARD_CHROME_Y,
          })
        : null,
    [dealt, narrow, width],
  );
  const placed = Boolean(phone || feature);

  // Until measured there are no frames to register, and a gate with nothing
  // registered would open on the spot.
  useGateHold(!placed);

  return (
    <div
      ref={stripRef}
      // Held open before measurement so the sections below do not jump up and
      // back down when the frames arrive. A little under what either layout comes
      // to, so it only ever settles downwards.
      className={`relative ${placed ? '' : 'min-h-[278px] strip:min-h-[46vw] wall:min-h-[530px]'}`}
    >
      <GateLoader />
      {phone ? (
        <div className="grid grid-cols-2 gap-3.5">
          {phone
            .flatMap((row) => (row.kind === 'wide' ? [row.photo] : row.photos).map((photo) => ({
              photo,
              wide: row.kind === 'wide',
            })))
            .map(({ photo, wide }, index) => (
              <StripFrame
                key={photo.id}
                photo={photo}
                crop={wide ? photo.width / photo.height : NARROW_CROP}
                sizes={wide ? '100vw' : '50vw'}
                index={index}
                className={wide ? 'col-span-2' : ''}
              />
            ))}
        </div>
      ) : null}
      {feature ? (
        <div className="flex items-start gap-5">
          <div className="shrink-0" style={{ width: feature.leadWidth }}>
            <StripFrame
              photo={feature.lead}
              crop={feature.leadRatio}
              sizes={`${Math.round(feature.leadWidth)}px`}
              index={0}
            />
          </div>
          {feature.sides.length > 0 ? (
            <div
              className="grid min-w-0 flex-1 gap-5"
              style={{ gridTemplateColumns: `repeat(${feature.columns}, minmax(0, 1fr))` }}
            >
              {feature.sides.map((photo, index) => (
                <StripFrame
                  key={photo.id}
                  photo={photo}
                  crop={FEATURE_SIDE_CROP}
                  // A lone card beside the lead is far wider than one of a block.
                  sizes={feature.sides.length === 1 ? '40vw' : '220px'}
                  index={index + 1}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** One frame, as its own component so it can count itself into the gate. */
function StripFrame({
  photo,
  crop,
  sizes,
  index,
  className = '',
}: {
  photo: PolaroidPhoto;
  crop: number;
  sizes: string;
  index: number;
  className?: string;
}) {
  const onSettled = useGatedAsset();
  return (
    <Link
      href={`/photos?${OPEN_PHOTO_PARAM}=${encodeURIComponent(photo.id)}`}
      className={`stagger-in block ${className}`}
      style={{ '--stagger': `${index * 45}ms` } as React.CSSProperties}
    >
      <Polaroid
        photo={photo}
        crop={crop}
        sizes={sizes}
        priority={index < 2}
        onSettled={onSettled}
      />
    </Link>
  );
}
