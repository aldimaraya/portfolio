'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CARD_PADDING, FRAME_HEIGHT, Polaroid, type PolaroidPhoto } from './Polaroid';
import { Lightbox } from './Lightbox';
import { DevelopingLoader } from '@/components/site/DevelopingLoader';
import { justifyRows } from '@/lib/photo/justify';
import { PHONE_PORTRAIT_CROP, phoneWallCells } from '@/lib/photo/phone-grid';
import { photoCaption } from '@/lib/photo/caption';
import { useAssetsReady } from '@/components/site/useAssetsReady';
import { useNarrow } from '@/components/site/useNarrow';

/**
 * Justified rows: justifyRows packs the photos into rows that span the measured
 * width exactly, and each frame is rendered at the height its row settled on.
 * Order comes in already sorted by colour — see sortPhotosForWall.
 *
 * The frames stay a single flat flex-wrap list rather than one element per row.
 * Because every row is packed to just under the container width, flex wraps at
 * exactly the row boundaries anyway — and keeping the list flat is what lets the
 * FLIP re-flow and the entry stagger below index straight into `photos`.
 */

/** Matches the container's gap-5. */
const GAP = 20;

/** Gap between one frame's arrival and the next. */
const STAGGER_STEP_MS = 45;

/**
 * Ceiling on the whole sequence. Without it the delay scales with the photo
 * count, and a wall of sixty would leave the last frames arriving four seconds
 * after the first — long past the point where it reads as staging rather than a
 * page still loading. Past the cap the remaining frames arrive together.
 *
 * Held to ~200ms: measured across a navigation the stagger was the last thing
 * still moving, ~650ms after the click, which reads as staging at 200 and as a
 * slow page at 450.
 */
const STAGGER_MAX_MS = 220;

/**
 * How close a frame must come before it reveals. Deliberately *ahead* of the
 * viewport rather than inside it: a frame is not mounted until it reveals, and
 * next/image cannot start fetching a frame that has not mounted. Revealing at
 * the bottom edge meant every image began downloading at the moment it became
 * visible, so the empty frame was always on screen first. This buys roughly a
 * screenful of head start.
 */
const REVEAL_MARGIN = '0px 0px 300px 0px';

/**
 * Frames loaded eagerly instead of lazily. Covers the first row or two at most
 * viewport widths — the images already on screen at first paint, which should
 * never be waiting on an intersection callback.
 */
const EAGER_FRAMES = 8;

/**
 * How many frames the cascade waits for. Fewer than are loaded eagerly, and
 * deliberately so: the gate costs whatever the *slowest* image in it costs, so
 * counting all eight put first paint 560ms later on a 5 Mbps line while the two
 * stragglers finished. One row is enough to make the cascade look like a wall
 * arriving rather than a row arriving; the rest land underneath it, behind their
 * own placeholder colours, while the visitor is looking at the top of the page.
 */
const GATE_FRAMES = 4;

/** Time a surviving frame takes to slide to its new place after a filter change. */
const REFLOW_MS = 320;

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PolaroidWall({
  photos,
  openPhotoId = null,
}: {
  photos: PolaroidPhoto[];
  /** A photo to open on arrival — see lib/photo/lightbox-link. */
  openPhotoId?: string | null;
}) {
  /**
   * The open photo, by id rather than position: a phone's wall is in a slightly
   * different order from a wide one (see `cells` below), so a position taken
   * before the window crosses the breakpoint would name a different photo after.
   */
  const [openId, setOpenId] = useState<string | null>(null);
  /** Opened by openPhotoId rather than a click — see Lightbox's `expand`. */
  const [fromLink, setFromLink] = useState(false);
  /**
   * Acted on once per request, during render rather than in an effect, so the
   * wall's first paint already has the lightbox up instead of flashing the bare
   * wall for a frame. A photo the current filters hide is simply not opened.
   */
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (openPhotoId && openPhotoId !== openedFor) {
    setOpenedFor(openPhotoId);
    if (photos.some((photo) => photo.id === openPhotoId)) {
      setOpenId(openPhotoId);
      setFromLink(true);
    }
  }
  /**
   * The wall waits on the top row only — never on the whole wall. Everything
   * past EAGER_FRAMES is lazy and reveals on scroll, so counting it would hold
   * the cascade behind images that have not been asked for yet and, on a long
   * wall, never resolve at all.
   */
  const { ready, showLoader, noteSettled } = useAssetsReady(
    Math.min(GATE_FRAMES, photos.length),
  );
  const wallRef = useRef<HTMLDivElement>(null);
  /** Where each frame sat before this render, for the re-flow below. */
  const lastRects = useRef(new Map<string, DOMRect>());
  /**
   * Zero until the wall has been measured. The first render — including the
   * server's — falls back to unjustified frames at the target height, which is
   * the right shape already; the measurement only tightens each row to the edge.
   */
  const [wallWidth, setWallWidth] = useState(0);
  /** Each frame's button, so the lightbox can grow out of the one you clicked. */
  const frames = useRef(new Map<string, HTMLButtonElement>());

  /**
   * On a phone (useNarrow) the wall is not justified rows but a two-column grid —
   * portraits paired at one crop, landscapes across a whole row — because rows
   * packed to a phone's width put a 120px portrait beside a 230px landscape and
   * wrapped one title but not the other, so no two cards in a row matched. The
   * grid needs portraits in pairs, which moves a portrait past a landscape now
   * and then (phoneWallCells); `shown` is that order, and everything that walks
   * the wall by position — the lightbox's arrows, its expand and shrink — walks
   * it rather than `photos`.
   */
  const narrow = useNarrow();
  const cells = useMemo(
    () => (narrow ? phoneWallCells(photos) : photos.map((photo) => ({ photo, wide: false }))),
    [photos, narrow],
  );
  const shown = useMemo(() => cells.map((cell) => cell.photo), [cells]);
  const openIndex = openId ? shown.findIndex((photo) => photo.id === openId) : -1;

  /**
   * Where the photo at an index currently sits on the wall, for the lightbox's
   * expand and shrink. Read on demand rather than captured at click: by the time
   * it closes you may have arrowed onto a different photo, and it should return
   * to that one's frame. Null when the frame is not on the wall — filtered out —
   * and the lightbox falls back to a plain fade.
   *
   * A frame that is on the wall but off screen is scrolled to first. That is the
   * photo opened from a link — the home page's frames, an edit's way back —
   * which arrives with the wall at its top, and the photo arrowed to from the
   * one clicked; either way, closing the lightbox should leave the visitor at the
   * photo they were looking at, not wherever the wall happened to be. Only when
   * none of it shows: a clicked frame is often cut by the edge of the window, and
   * scrolling to that one would move the wall out from under the click. Instant,
   * not smooth: it happens behind the overlay, and the shrink that follows needs
   * the frame's final position.
   */
  const originFor = useCallback(
    (index: number) => {
      const id = shown[index]?.id;
      const frame = id ? frames.current.get(id) : undefined;
      if (!frame) return null;
      const rect = frame.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight) return rect;
      frame.scrollIntoView({ block: 'center', behavior: 'instant' });
      return frame.getBoundingClientRect();
    },
    [shown],
  );

  // Width, not a breakpoint: the packing has to react to the sidebar-less mobile
  // layout and to a window drag alike, and only the real box knows. Re-attached
  // when the wall comes back from empty: filters that match nothing unmount the
  // box, and the observer would go on watching the old one.
  const empty = photos.length === 0;
  useLayoutEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;

    const observer = new ResizeObserver(([entry]) => {
      // Rounded down so a fractional width can never exceed the box and push the
      // last frame of a row onto its own line.
      setWallWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(wall);
    return () => observer.disconnect();
  }, [empty]);

  /**
   * Keyed by id rather than index so the lookup survives a filter change, where
   * the same photo lands at a different position.
   */
  const placement = useMemo(() => {
    const rows = justifyRows(
      photos.map((photo) => ({
        id: photo.id,
        ratio: photo.height > 0 ? photo.width / photo.height : 1,
      })),
      wallWidth,
      { targetHeight: FRAME_HEIGHT, gap: GAP, padding: CARD_PADDING },
    );
    return new Map(rows.flat().map((item) => [item.id, item]));
  }, [photos, wallWidth]);

  /**
   * Keeps the wall at the open photo while the lightbox covers it, rather than
   * leaving the whole trip to the moment it closes. A photo opened from a link
   * can be sixty rows down a wall that is still at its top, and a frame that far
   * away has not revealed or fetched its image: closing onto it showed a gap that
   * filled in afterwards. Does nothing while the frame is on screen, so a photo
   * clicked on the wall stays put.
   *
   * After the wall is measured, because until then its rows are not where they
   * will be — hence the two layout values among the dependencies.
   */
  useLayoutEffect(() => {
    if (openIndex !== -1 && wallWidth > 0) originFor(openIndex);
  }, [openIndex, originFor, wallWidth, placement]);

  /**
   * Filtering rewrites the wall in place — same pathname, so the page itself is
   * not remounted and surviving frames would otherwise jump to their new slots.
   * This is FLIP: read where each one has landed, then play it back from where
   * it used to be. Only frames that survived the change have a previous
   * position; newly matched ones fall through to the entry animation instead.
   */
  useLayoutEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;

    const previous = lastRects.current;
    const current = new Map<string, DOMRect>();
    const items = Array.from(wall.children) as HTMLElement[];
    const reduced = prefersReducedMotion();

    // By the id on the element, not by position in `photos`: on a phone the
    // grid's order is not quite the prop's.
    items.forEach((item) => {
      const id = item.dataset.photoId;
      if (!id) return;

      const box = item.getBoundingClientRect();
      current.set(id, box);

      const before = previous.get(id);
      if (!before || reduced) return;

      const dx = before.left - box.left;
      const dy = before.top - box.top;
      // Sub-pixel drift is not worth an animation, and animating every frame on
      // every render would fight the entry stagger.
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      item.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }],
        { duration: REFLOW_MS, easing: EASE },
      );
    });

    lastRects.current = current;
  }, [photos]);

  /**
   * Frames below the fold wait for the scroll to reach them. Only those are held
   * back: anything already on screen keeps the entry stagger it would have had,
   * so nothing that was visible at first paint blinks out to be revealed again.
   */
  useLayoutEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;
    // A reduced-motion visitor gets the whole wall at once. Hiding content until
    // it is scrolled to is motion in its own right, however gently it arrives.
    if (prefersReducedMotion()) return;

    const items = Array.from(wall.children) as HTMLElement[];
    const pending = items.filter(
      (item) => item.getBoundingClientRect().top > window.innerHeight,
    );
    for (const item of pending) item.dataset.pending = 'true';
    if (pending.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Entries arrive together for a row scrolled into view at once; ordering
        // their delays turns that into the same left-to-right sweep as the
        // initial load rather than the whole row flashing on.
        let order = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const item = entry.target as HTMLElement;
          // Capped like the initial load. A batch large enough to pass the cap
          // is exactly the case the cap exists for, and this path can produce
          // one: the observer's margin reaches 300px past the fold, so several
          // rows can reveal in a single callback.
          item.style.setProperty(
            '--stagger',
            `${Math.min(order * STAGGER_STEP_MS, STAGGER_MAX_MS)}ms`,
          );
          order += 1;
          delete item.dataset.pending;
          observer.unobserve(item);
        }
      },
      { rootMargin: REVEAL_MARGIN },
    );

    for (const item of pending) observer.observe(item);
    return () => observer.disconnect();
  }, [photos]);

  if (photos.length === 0) {
    return <p className="text-sm text-ash">No photos match these filters.</p>;
  }

  return (
    <>
      {showLoader ? <DevelopingLoader /> : null}
      <div
        ref={wallRef}
        data-assets-loading={ready ? undefined : 'true'}
        className={narrow ? 'grid grid-cols-2 gap-3.5' : 'flex flex-wrap gap-5'}
      >
        {cells.map(({ photo, wide }, index) => (
          <button
            key={photo.id}
            data-photo-id={photo.id}
            ref={(node) => {
              if (node) frames.current.set(photo.id, node);
              else frames.current.delete(photo.id);
            }}
            type="button"
            aria-label={`Open ${photoCaption(photo).label} full screen`}
            onClick={() => {
              setOpenId(photo.id);
              setFromLink(false);
            }}
            className={`stagger-in max-w-full text-left${wide ? ' col-span-2' : ''}`}
            // The delay rides on a custom property so the keyframes stay in the
            // stylesheet; only the one per-item number comes from here.
            style={
              {
                '--stagger': `${Math.min(index * STAGGER_STEP_MS, STAGGER_MAX_MS)}ms`,
              } as React.CSSProperties
            }
          >
            {narrow ? (
              <Polaroid
                photo={photo}
                crop={wide ? photo.width / photo.height : PHONE_PORTRAIT_CROP}
                sizes={wide ? '100vw' : '50vw'}
                priority={index < EAGER_FRAMES}
                onSettled={index < GATE_FRAMES ? noteSettled : undefined}
              />
            ) : (
              <Polaroid
                photo={photo}
                height={placement.get(photo.id)?.height}
                width={placement.get(photo.id)?.width}
                priority={index < EAGER_FRAMES}
                onSettled={index < GATE_FRAMES ? noteSettled : undefined}
              />
            )}
          </button>
        ))}
      </div>
      {/* On the body rather than in the page. Opened from a link, the lightbox
          mounts while the page is still rising into place, and a transformed
          ancestor is what `fixed` measures against: it opened squeezed into the
          page's column and snapped to full screen when the entrance ended. There
          is no body to put it on while the server renders, which `next dev`
          does for ?photo= links; useNarrow is null exactly then. */}
      {openIndex !== -1 && narrow !== null
        ? createPortal(
            <Lightbox
              photos={shown}
              index={openIndex}
              originFor={originFor}
              expand={!fromLink}
              onClose={() => setOpenId(null)}
              onNavigate={(index) => setOpenId(shown[index]?.id ?? null)}
            />,
            document.body,
          )
        : null}
    </>
  );
}
