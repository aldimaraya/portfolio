'use client';

import Image from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LikeButton } from '@/components/engagement/LikeButton';
import { recordStillView } from '@/components/engagement/useEngagement';
import { AdminEditLink } from '@/components/site/AdminEditLink';
import { placeholderColor } from '@/lib/color/analyze';
import { photoCaption } from '@/lib/photo/caption';
import { gestureHintSeen, rememberGestureHint } from '@/lib/photo/gesture-hint';
import { editPhotoHref } from '@/lib/photo/lightbox-link';
import type { PolaroidPhoto } from './Polaroid';

interface LightboxProps {
  photos: PolaroidPhoto[];
  index: number;
  /** The wall frame this photo occupies, or null if it is not on screen. */
  originFor?: (index: number) => DOMRect | null;
  /**
   * Whether to grow out of the photo's frame on open. False for a photo opened
   * from a link: the wall behind it is still on its first, unmeasured layout,
   * so the frame is not where it is about to be, and the mat swept in from
   * wherever that was — usually the top of the page. A fade is the honest entry.
   */
  expand?: boolean;
  onClose: () => void;
  onNavigate: (index: number) => void;
}

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * The expand out of the wall frame. Its own curve, not EASE: EASE does three
 * quarters of its travel in the first quarter of its time, which suits a slide
 * or a spring-back but turned the expand into a pop. This one starts gently and
 * spends its time in the middle, so the print is seen leaving the wall.
 */
const EXPAND_MS = 360;
const EXPAND_EASE = 'cubic-bezier(0.33, 0, 0.2, 1)';
/** Kept in step with .lightbox[data-flip='true'][data-closing='true'] in globals.css. */
const COLLAPSE_MS = 220;

/** One photo sliding off as the next slides on. */
const SLIDE_MS = 260;
const SLIDE_DISTANCE = 56;

/** How far a finger must travel before the release counts as a swipe. */
const SWIPE_THRESHOLD = 60;
/**
 * Dismissal asks for a longer pull than a sideways swipe. Leaving costs more
 * than turning the page, so it should be harder to do by accident — and a
 * downward drag is also what a thumb does when it slips.
 */
const DISMISS_THRESHOLD = 110;
/**
 * How long the gesture hint is up: the delay plus the duration of the
 * .gesture-hint timeline in globals.css (0.4s + 3.6s), which it must match — the
 * timer is what unmounts it once the demonstration has finished.
 */
const HINT_MS = 4000;

/** How long the lightbox must stay on a photo for it to count as viewed. */
const VIEW_DWELL_MS = 1000;

/**
 * The mat follows the finger at less than full speed. A drag that tracks 1:1
 * feels like the photo has come loose; damped, it reads as resistance that
 * something is holding.
 */
const DRAG_DAMPING = 0.45;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Starts the fade in, unless the photo was already marked as cached on mount. */
function markLoaded(image: HTMLImageElement) {
  if (!image.dataset.loaded) image.dataset.loaded = 'true';
}

export function Lightbox({
  photos,
  index,
  originFor,
  expand = true,
  onClose,
  onNavigate,
}: LightboxProps) {
  const photo = photos[index];
  const searchParams = useSearchParams();
  /**
   * The overlay has to outlive the decision to close it, or there is nothing
   * left on screen to animate. Every dismissal sets this instead of unmounting,
   * and the animation's own end event is what finally calls onClose.
   */
  const [closing, setClosing] = useState(false);
  const requestClose = useCallback(() => setClosing(true), []);

  const overlayRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  /**
   * The photo's own rendered width, and the caption's cap. The mat has no width
   * of its own — it sizes to its widest child — so without this, a caption
   * whose text runs longer than a narrow portrait photo stretches the whole mat
   * out to fit it on one line instead of wrapping. Measured rather than guessed:
   * the photo's rendered width depends on both its aspect ratio and the
   * viewport, so no fixed number is right for every photo.
   */
  const [captionWidth, setCaptionWidth] = useState<number>();
  /**
   * The photo whose optimised copy failed, now being fetched straight from R2.
   * The optimiser gives its own fetch of the original seven seconds, and a large
   * original on a slow line runs out of them — the browser has no such limit.
   * Without this the photo would wait on its colour forever, faded out with
   * nothing coming. Held by id so the next photo starts optimised again.
   */
  const [direct, setDirect] = useState<string | null>(null);
  /** Whether the expand ran, which is also whether the shrink should. */
  const expanded = useRef(false);
  /** What the last render showed, for whether to slide and in which direction. */
  const shown = useRef({ index, id: photo?.id });
  /** Live touch: where the finger landed, and how far it has travelled. */
  const drag = useRef<{
    x: number;
    y: number;
    dx: number;
    dy: number;
    axis: 'none' | 'x' | 'y';
  } | null>(null);
  /**
   * The gesture hint. Shown on touch only, where the arrows are not, and only
   * until it has been read or acted on — a caption that never leaves is a
   * caption on the photograph. And only on the first photo opened in a session
   * (lib/photo/gesture-hint.ts). Read once, on mount: the lightbox only ever
   * renders in the browser, opened from a click or from the URL after
   * hydration, so there is no server render for this to disagree with.
   */
  const [hint, setHint] = useState(() => !gestureHintSeen());

  // Wrapping keeps the arrows live at both ends, so holding a key never leaves
  // you stuck on the last frame wondering whether the control broke.
  const step = useCallback(
    (delta: number) => onNavigate((index + delta + photos.length) % photos.length),
    [index, photos.length, onNavigate],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') requestClose();
      else if (event.key === 'ArrowRight') step(1);
      else if (event.key === 'ArrowLeft') step(-1);
      else return;
      event.preventDefault();
    }

    document.addEventListener('keydown', onKeyDown);
    // The wall behind the overlay must not scroll while the lightbox owns the
    // arrow keys.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [requestClose, step]);

  // A view is the lightbox resting on a photo, not passing through it: arrowing
  // across the wall to reach one should not count every photo on the way.
  useEffect(() => {
    const timer = setTimeout(() => recordStillView(photo.id), VIEW_DWELL_MS);
    return () => clearTimeout(timer);
  }, [photo.id]);

  useEffect(() => {
    if (!hint) return;
    // Remembered as soon as it starts, not when it finishes: closing the
    // lightbox halfway through still counts as having been shown it.
    rememberGestureHint();
    const timer = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(timer);
  }, [hint]);

  /**
   * Tracks the photo's own rendered width for the caption cap above. A
   * ResizeObserver rather than a one-off measurement: the same width has to
   * keep up with a window resize, not just a photo change. Re-created per
   * photo because the image swaps to a new element (`key={photo.id}` below),
   * which orphans whatever the observer was watching.
   */
  useLayoutEffect(() => {
    const node = imageRef.current;
    if (!node) return;

    // Before paint, so a photo the browser already had never shows a frame of
    // bare colour — see .lightbox-photo[data-loaded] for why it skips the fade.
    if (node.complete && node.naturalWidth > 0) node.dataset.loaded = 'cached';

    const observer = new ResizeObserver(([entry]) => setCaptionWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [photo.id]);

  /**
   * The expand. FLIP, the same technique the wall uses for its re-flow: the mat
   * is already laid out at full size, so it is played back from the frame you
   * clicked — offset to that frame's centre and scaled down to its width —
   * which reads as the print being lifted off the wall rather than a new panel
   * appearing over it.
   *
   * Runs once, on open. Reduced motion, or a frame that is not on screen to
   * grow from, leaves this alone and the overlay's own fade carries the entry.
   *
   * The cleanup is load-bearing, not tidiness. Strict Mode runs this twice on
   * mount, and the second run measures the mat while the first animation is
   * still holding it over the wall frame — so it computes an expand of nothing,
   * which, being the newer animation, overrides the real one.
   */
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const figure = figureRef.current;
    const origin = expand ? originFor?.(index) : null;
    if (!overlay || !figure || !origin || prefersReducedMotion()) return;

    const box = figure.getBoundingClientRect();
    if (box.width === 0 || origin.width === 0) return;

    const animation = figure.animate(
      [
        { transform: flipTransform(origin, box), opacity: 0.4 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: EXPAND_MS, easing: EXPAND_EASE },
    );
    expanded.current = true;
    // Tells the stylesheet the mat is carrying the motion itself, so the overlay
    // fades in only its backdrop — see .lightbox[data-flip]. Set here, before
    // paint, rather than rendered, because only this effect knows whether there
    // was a frame to grow from; and written to the element for the same reason
    // as the photo's data-loaded.
    overlay.dataset.flip = 'true';

    return () => {
      animation.cancel();
      expanded.current = false;
      delete overlay.dataset.flip;
    };
    // Open only — `index` is deliberately not a dependency, or every arrow press
    // would re-run the expand instead of the slide below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The shrink, back into whichever frame is now underneath. */
  useLayoutEffect(() => {
    const figure = figureRef.current;
    if (!closing || !figure) return;

    // Asked for even when there is no shrink to aim: asking is also what scrolls
    // the wall to this photo, and that has to happen before the overlay starts
    // to clear or the wall is seen in the wrong place and then jumping.
    const origin = originFor?.(index);
    if (!expanded.current) return;

    const box = figure.getBoundingClientRect();

    figure.animate(
      [
        { transform: 'none', opacity: 1 },
        // No frame to return to — the photo was filtered away, or the wall has
        // been scrolled past it. Settling in place is the honest ending.
        origin && box.width > 0
          ? { transform: flipTransform(origin, box), opacity: 0.2 }
          : { transform: 'scale(0.96)', opacity: 0 },
      ],
      { duration: COLLAPSE_MS, easing: 'ease-in', fill: 'forwards' },
    );
  }, [closing, index, originFor]);

  /**
   * The slide. The mat is one element reused across photos, so there is no
   * outgoing copy to animate against the incoming one; instead the new photo
   * enters from the side it came from, which carries the direction on its own.
   */
  useLayoutEffect(() => {
    const figure = figureRef.current;
    const previous = shown.current;
    shown.current = { index, id: photo?.id };

    // By photo, not index: the wall's order changes with the layout, and the same
    // photo at a new position has not gone anywhere.
    if (!figure || previous.id === photo?.id || closing || prefersReducedMotion()) return;

    // Modular, so the wrap from the last photo to the first still slides
    // forwards rather than racing back through the whole set.
    const forward = (index - previous.index + photos.length) % photos.length <= photos.length / 2;

    figure.animate(
      [
        { transform: `translateX(${forward ? SLIDE_DISTANCE : -SLIDE_DISTANCE}px)`, opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: SLIDE_MS, easing: EASE },
    );
  }, [index, photo?.id, photos.length, closing]);

  /** Follows the finger, then either completes the swipe or springs back. */
  const onTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    drag.current = { x: touch.clientX, y: touch.clientY, dx: 0, dy: 0, axis: 'none' };
    // Whoever is dragging has worked out the gesture; the instructions are just
    // in the way now.
    setHint(false);
  };

  const onTouchMove = (event: React.TouchEvent) => {
    const state = drag.current;
    const figure = figureRef.current;
    if (!state || !figure) return;

    const touch = event.touches[0];
    const dx = touch.clientX - state.x;
    const dy = touch.clientY - state.y;

    // The first few pixels decide what the gesture is, and it stays that way for
    // the rest of the drag: a swipe that changed its mind halfway would either
    // turn the page or close the lightbox depending on where the finger happened
    // to stop.
    if (state.axis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      state.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    }

    if (state.axis === 'x') {
      state.dx = dx;
      figure.style.transform = `translateX(${dx * DRAG_DAMPING}px)`;
      figure.style.opacity = `${Math.max(0.4, 1 - Math.abs(dx) / 600)}`;
      return;
    }

    // Downward only. Dragging up has nowhere to go — there is nothing above the
    // photo to reveal — so an upward pull just holds still rather than lifting
    // the print off the top of the screen.
    state.dy = Math.max(0, dy);
    figure.style.transform = `translateY(${state.dy * DRAG_DAMPING}px)`;
    figure.style.opacity = `${Math.max(0.3, 1 - state.dy / 500)}`;
  };

  const onTouchEnd = () => {
    const state = drag.current;
    const figure = figureRef.current;
    drag.current = null;
    if (!state || !figure || state.axis === 'none') return;

    const travelled = state.axis === 'x' ? state.dx : state.dy;

    // Cleared before either ending: the closing shrink animates from `transform:
    // none`, and an inline transform left over from the drag would fight it.
    figure.style.transform = '';
    figure.style.opacity = '';

    if (state.axis === 'y') {
      if (state.dy >= DISMISS_THRESHOLD) {
        requestClose();
        return;
      }
    } else if (Math.abs(state.dx) >= SWIPE_THRESHOLD && photos.length > 1) {
      // Swiping left pulls the next photo in from the right, matching the way a
      // stack of prints moves under your thumb.
      step(state.dx < 0 ? 1 : -1);
      return;
    }

    // Short of the threshold: back to where it was, from wherever the finger let
    // go, so the gesture resolves rather than snapping.
    const axis = state.axis === 'x' ? 'X' : 'Y';
    figure.animate(
      [
        { transform: `translate${axis}(${travelled * DRAG_DAMPING}px)` },
        { transform: 'none' },
      ],
      { duration: 200, easing: EASE },
    );
  };

  if (!photo) return null;

  const caption = photoCaption(photo);

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={caption.label}
      // zoom-out on the backdrop, default over the photo itself — the cursor
      // tells you which regions dismiss and which do not.
      className="lightbox fixed inset-0 z-50 flex cursor-zoom-out flex-col bg-black/95 backdrop-blur-sm"
      data-closing={closing ? 'true' : undefined}
      onClick={requestClose}
      // Scoped to this element: the entry animation on a child would otherwise
      // bubble up here and tear the overlay down the moment it opened.
      onAnimationEnd={(event) => {
        if (closing && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="lightbox-chrome flex items-center justify-between px-5 py-4 text-xs">
        <div className="font-mono tracking-[0.05em] text-ash">
          {index + 1} / {photos.length}
        </div>
        <div className="flex items-center gap-4">
          {/* Renders nothing for a visitor. The click must not reach the
              backdrop, whose job is to dismiss — leaving here should be a
              navigation, not a dismissal that happens to navigate. */}
          <span onClick={(event) => event.stopPropagation()}>
            <AdminEditLink
              href={editPhotoHref(photo.id, searchParams.toString())}
              label="Edit photo"
            />
          </span>
          <button
            type="button"
            aria-label="Close"
            onClick={requestClose}
            className="px-2 py-1 text-lg leading-none text-ash transition hover:text-gold"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6">
        <NavButton side="left" disabled={photos.length < 2} onClick={() => step(-1)} />
        {/* The mat, echoing the wall's polaroids: even margins with a deeper
            foot, and the caption printed on the paper rather than floating on
            the backdrop below it. Sized by the image inside it, so it hugs a
            portrait frame instead of spanning the viewport. */}
        <figure
          ref={figureRef}
          // touch-none because the mat now owns both axes: without it Safari
          // claims the vertical drag for its own overscroll bounce and the
          // dismiss never fires.
          // gesture-follow is the mat giving under the hint's finger; it comes
          // off with the hint, at the first real touch, before any drag can
          // write an inline transform for the CSS animation to override.
          className={`flex touch-none cursor-default flex-col rounded-sm bg-mat p-3 pb-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.6)] ${
            hint ? 'gesture-follow' : ''
          }`}
          data-browse={photos.length > 1}
          // Clicks on the photo itself shouldn't dismiss — only the backdrop.
          onClick={(event) => event.stopPropagation()}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
        >
          {/* The wall's placeholder, carried up to the mat: the photo's average
              colour fills its box until the pixels land, and the photo fades in
              over it, so a slow load reads as the print developing rather than
              an empty mat that suddenly fills. */}
          <div
            className="lightbox-print relative"
            style={{ backgroundColor: placeholderColor(photo) }}
          >
            {hint ? <GestureHint browse={photos.length > 1} /> : null}
            <Image
              key={photo.id}
              ref={imageRef}
              src={photo.imageUrl}
              alt={caption.label}
              // Intrinsic dimensions rather than `fill`: the mat has to take its
              // size from the picture, and a filled image contributes none.
              width={photo.width}
              height={photo.height}
              sizes="100vw"
              priority
              // The picture is dragged by its mat, not on its own — without this,
              // a swipe on the photo starts a native image drag instead.
              draggable={false}
              className="lightbox-photo"
              // Written straight to the element rather than through state: the
              // key above gives every photo a fresh <img>, so there is nothing to
              // reset, and a re-render for a value only CSS reads buys nothing.
              // Deliberately not on error: a photo that never arrives stays
              // hidden, and its colour on the mat beats a broken-image icon.
              onLoad={(event) => markLoaded(event.currentTarget)}
              // One retry, past the optimiser — see `direct`. A failure from R2
              // itself sets the same id again, which renders nothing new.
              unoptimized={direct === photo.id}
              onError={() => setDirect(photo.id)}
              // The ratio and width size the box before load — see .lightbox-photo.
              style={
                {
                  '--photo-ratio': `${photo.width} / ${photo.height}`,
                  '--photo-width': `${photo.width}px`,
                } as React.CSSProperties
              }
            />
          </div>
          {/* Capped to the photo's own rendered width (captionWidth, tracked above),
              not the other way around — the mat sizes itself to its widest child, and
              without this a long caption on a narrow portrait photo would stretch the
              whole mat out to fit it on one line instead of wrapping under the photo. */}
          <figcaption
            className="mt-3 mb-1 px-1 text-center"
            style={{ maxWidth: captionWidth }}
          >
            <div className="text-sm font-bold tracking-[0.04em] text-matink uppercase">
              {caption.heading}
            </div>
            {caption.meta ? (
              <div className="mt-1 font-mono text-[0.7rem] tracking-[0.05em] text-matmeta uppercase">
                {caption.meta}
              </div>
            ) : null}
            {/* On the print, under its caption, as a labelled pill — a bare
                heart here read as an ornament, and in the control row above it
                was too far from the photo it belongs to. Keyed by photo, so the
                pop from liking one does not replay on the next one stepped to.
                Its height is in --lightbox-chrome. */}
            <LikeButton key={photo.id} kind="stills" id={photo.id} variant="pill" tone="mat" className="mt-2.5" />
          </figcaption>
        </figure>
        <NavButton side="right" disabled={photos.length < 2} onClick={() => step(1)} />

      </div>
      <Prefetch photos={photos} index={index} />
    </div>
  );
}

/**
 * The two photos an arrow press away, fetched while you are still looking at
 * this one. Unlike the wall — where "either side" is a whole row and scrolling
 * is continuous — the lightbox has exactly two candidates and a keypress moves
 * to one of them instantly, so there is no cheaper moment to pay for them.
 *
 * Rendered rather than preloaded by hand so the URLs come from next/image's own
 * optimizer, matching the `sizes` the real photo will ask for and therefore
 * landing in the browser cache under the same key. Wraps at both ends, as `step`
 * does — at the last photo, the next one really is the first.
 */
function Prefetch({ photos, index }: { photos: PolaroidPhoto[]; index: number }) {
  if (photos.length < 2) return null;

  const neighbours = new Set(
    [1, -1].map((delta) => (index + delta + photos.length) % photos.length),
  );
  // A pair of photos wraps onto itself; the current one is never worth refetching.
  neighbours.delete(index);

  return (
    // Off-screen but still laid out: display:none would leave the fetch to the
    // browser's discretion, and a zero-size box would have next/image pick a
    // thumbnail-width candidate that the real render then discards.
    <div aria-hidden className="pointer-events-none fixed h-px w-px overflow-hidden opacity-0">
      {[...neighbours].map((neighbour) => {
        const photo = photos[neighbour];
        return (
          <Image
            key={photo.id}
            src={photo.imageUrl}
            alt=""
            width={photo.width}
            height={photo.height}
            sizes="100vw"
            // Eager, not priority: this has to start now, but a <link rel=preload>
            // reinjected on every arrow press would compete with the photo on
            // screen rather than filling in behind it.
            loading="eager"
          />
        );
      })}
    </div>
  );
}

/**
 * The transform that puts an element of size `box` back over `origin`: centres
 * matched first, then scaled by width. Height is deliberately not matched —
 * the wall frame and the lightbox mat carry different amounts of caption, and
 * scaling each axis to fit would stretch the print on the way up.
 */
function flipTransform(origin: DOMRect, box: DOMRect): string {
  const dx = origin.left + origin.width / 2 - (box.left + box.width / 2);
  const dy = origin.top + origin.height / 2 - (box.top + box.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${origin.width / box.width})`;
}

/**
 * The phone's replacement for the arrows, acted out on the print itself: the
 * translucent dot iPhone screen recordings use for a finger presses the photo
 * and drags it — left, as if to the next photo, then down, as if to close —
 * while the mat gives a little under it (.gesture-follow on the figure) and a
 * line at the foot of the photo names each move. Shown rather than told: a
 * line of text up by the counter was read as a caption and skipped, and
 * arrows drawn on the print were either too stiff or too loud. Once, on open,
 * then gone — anything that stays on a photograph is clutter on it.
 *
 * The dot is drawn three times, the two copies lagging behind it as a short
 * motion trail. With a single photo there is nothing to browse to, so only the
 * downward half plays. The timeline lives in .gesture-hint in globals.css.
 */
function GestureHint({ browse }: { browse: boolean }) {
  return (
    <div
      aria-hidden
      data-browse={browse}
      className="gesture-hint pointer-events-none absolute inset-0 z-10 overflow-hidden sm:hidden"
    >
      <span className="gesture-touch gesture-trail-2" />
      <span className="gesture-touch gesture-trail-1" />
      <span className="gesture-touch" />
      {browse ? <span className="gesture-label gesture-label-x">Swipe to browse</span> : null}
      <span className="gesture-label gesture-label-y">Swipe down to close</span>
      <span className="gesture-label gesture-label-calm">
        {browse ? 'Swipe to browse · ' : ''}Swipe down to close
      </span>
    </div>
  );
}

function NavButton({
  side,
  disabled,
  onClick,
}: {
  side: 'left' | 'right';
  disabled: boolean;
  onClick: () => void;
}) {
  if (disabled) return null;

  return (
    <button
      type="button"
      aria-label={side === 'left' ? 'Previous photo' : 'Next photo'}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      // Hidden on a phone, where they had nowhere to sit but on top of the
      // photograph and the swipe already does the job better. A pointer has no
      // swipe, so from sm up they stay.
      className={`lightbox-chrome absolute ${side === 'left' ? 'left-2' : 'right-2'} z-10 hidden h-12 w-12 items-center justify-center rounded-full bg-frame/70 text-2xl text-ash transition hover:bg-frame hover:text-gold sm:flex`}
    >
      {side === 'left' ? '‹' : '›'}
    </button>
  );
}
