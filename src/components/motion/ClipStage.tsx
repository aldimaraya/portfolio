'use client';

import { useEffect, useRef, useState } from 'react';
import { frameCode } from '@/lib/video/roll';
import { frameRatio, gateStyles } from '@/lib/video/frame';
import { youtubeWatchUrl } from '@/lib/markdown/media';

/** Link a clip page with this to arrive in theater mode — see ClipStage. */
export const THEATER_HASH = '#theater';

export interface StageClip {
  videoUrl: string;
  posterImageUrl: string;
  width: number;
  height: number;
  title: string;
  /** Empty when the clip has no full-resolution copy on YouTube. */
  youtubeId: string;
}

/**
 * The projector gate: one clip, at the size it was shot, running on arrival.
 *
 * Autoplay is a request, not a guarantee — every browser refuses it for a clip
 * with sound until the visitor has interacted with the site, and iOS refuses it
 * outright on a metered connection with Low Power Mode on. So playback is
 * started by hand from an effect rather than by the `autoPlay` attribute: the
 * attribute gives no way to find out that it was denied, which is exactly the
 * case that has to be handled. On refusal the cover stays up with a play
 * control over it, which is what the visitor needs anyway.
 *
 * The cover is drawn here, over the video, not left to the `poster` attribute:
 * Safari drops its poster the moment play() is called, refused or not, and shows
 * the first frame instead — which for a clip that fades in is a black box.
 *
 * Deliberately not muted-to-force-it. A silent autoplay always succeeds, so it
 * would look like the better default, but these clips are graded and mixed —
 * starting one silently and letting the visitor discover the sound later is a
 * worse first impression than one that waits for a click.
 */
export function ClipStage({
  clip,
  index,
  letter,
}: {
  clip: StageClip;
  index: number;
  letter: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  // Whether the clip has ever run. Both states are set from the element's own
  // events rather than from the attempt below, which is what lets one flag cover
  // every reason the clip might be sitting on its cover — autoplay refused, or
  // reduced motion honoured. From `playing`, never `play`: Safari fires `play`
  // and then `pause` for an autoplay it refuses, so `play` proves nothing.
  const [started, setStarted] = useState(false);
  // Asked to play, but no frame yet. iOS ignores `preload`, so on a phone the
  // first press can wait on the network, and the cover would look dead meanwhile.
  const [cueing, setCueing] = useState(false);
  // The cover hides the browser's own error state, so it has to say so itself.
  const [failed, setFailed] = useState(false);
  const coverRef = useRef<HTMLButtonElement>(null);
  // The stored dimensions shape the gate before the file has said anything, so
  // nothing jumps on load — but a clip uploaded before width/height were stored
  // carries 0×0 and is shaped by FRAME_FALLBACK_RATIO's guess, which mattes a
  // 4:3 frame inside a 16:9 box. The element knows the real answer as soon as it
  // has metadata, and it is a better source than the row: it is the file.
  const [measured, setMeasured] = useState<number | null>(null);
  // Theater mode: the gate lifted out of the page to fill the window. Not the
  // native fullscreen, which the player already offers — this keeps the slate
  // and the site's own frame, and does not ask the OS for anything.
  const [theater, setTheater] = useState(false);

  // One ratio, two styles — the panel is sized by it, the frame is shaped by it.
  const gate = gateStyles(measured ?? frameRatio(clip));

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;

    // Autoplaying video is motion in the strongest sense, and this site treats
    // the preference as off rather than gentler everywhere else — the sprite
    // previews stop dead, the projector parks. Honouring it here costs a click
    // and keeps that rule whole.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Nothing to do on refusal: the cover and the play control are already
    // what the visitor is looking at, because `started` is still false.
    element.play().catch(() => {});
  }, []);

  function start() {
    const element = videoRef.current;
    if (!element) return;
    // An element that has errored refuses every play() until it is reloaded.
    if (element.error) {
      setFailed(false);
      element.load();
    }
    element.play().catch(() => {});
  }

  // Arriving with #theater opens straight into theater mode: the home page's
  // phone cards link that way, because a clip at a phone's column width is a
  // strip of picture under the header. A hash rather than a query parameter, so
  // the page stays static — reading search params would need a Suspense
  // boundary or a dynamic render. Dropped once read, so the address bar and a
  // link copied from it are the plain clip page; leaving theater should not be
  // undone by a reload.
  useEffect(() => {
    if (window.location.hash !== THEATER_HASH) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the hash is only readable after hydration; reading it in render would mismatch the static HTML
    setTheater(true);
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, '', `${pathname}${search}`);
  }, []);

  // `t` toggles, as it does on the players people already know; Escape leaves.
  // Ignored while typing, and with a modifier held, so it never eats a browser
  // shortcut or a letter meant for a field.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]'))
        return;

      if (event.key === 't' || event.key === 'T') setTheater((on) => !on);
      else if (event.key === 'Escape') setTheater(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The page behind keeps its scroll position but must not scroll under the
  // overlay — a wheel over the frame would otherwise move a page nobody can see.
  useEffect(() => {
    if (!theater) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [theater]);

  return (
    <div
      data-playing={playing ? 'true' : 'false'}
      data-theater={theater ? 'true' : 'false'}
      // The panel carries the size budget, so the gate closes around the clip
      // rather than framing a small frame in a wide empty surround. The ratio
      // published here is what .clip-gate turns into a width, and what
      // .clip-theater turns into one against the whole window.
      style={gate.panel}
      className={
        theater
          ? // Above the header and the newsletter prompt (z-50).
            'clip-stage clip-theater fixed inset-0 z-[60] flex flex-col bg-black p-4'
          : 'clip-stage clip-gate mx-auto rounded-sm border border-goldline bg-frame p-3 pb-3.5'
      }
    >
      {/* Wraps rather than overflowing: with the YouTube link and "Exit theater" both
          showing, the slate is wider than a 360px phone's gate. */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-[0.7rem] font-semibold tracking-[0.08em] text-gold uppercase">
        <span className="flex items-center gap-2.5">
          {/* The same ring-and-cross as the head of the roll: one mechanism,
              shown here doing the thing it does when there is film running. */}
          <span className="spool-gate relative block h-[15px] w-[15px] rounded-full border-[1.5px] border-gold">
            <span className="absolute top-1/2 right-px left-px h-px -translate-y-1/2 bg-gold" />
            <span className="absolute top-px bottom-px left-1/2 w-px -translate-x-1/2 bg-gold" />
          </span>
          <span>{playing ? 'Projecting' : started ? 'Paused' : 'Ready'}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>Frame {frameCode(index, letter)}</span>
          {/* A link out, not an embedded YouTube player: the gate keeps playing
              our own file, so the page stays free of third-party scripts and
              cookies until the visitor chooses to go. The local clip is paused
              on the way out, or it would carry on playing to an empty tab —
              but not on a modified click, which opens YouTube behind this tab
              for later and leaves the visitor watching here. */}
          {clip.youtubeId ? (
            <a
              href={youtubeWatchUrl(clip.youtubeId)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                videoRef.current?.pause();
              }}
              title="Watch the full-resolution version on YouTube"
              className="text-ash uppercase transition hover:text-gold"
            >
              YouTube ↗
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => setTheater((on) => !on)}
            aria-pressed={theater}
            title={
              theater ? 'Leave theater mode (t or Esc)' : 'Theater mode (t)'
            }
            className="flex items-center gap-1.5 text-ash uppercase transition hover:text-gold"
          >
            <TheaterIcon />
            {theater ? 'Exit theater' : 'Theater'}
          </button>
        </span>
      </div>

      {/* In theater the frame is centred in whatever height the slate leaves;
          outside it this wrapper is an ordinary block and changes nothing. */}
      <div
        className={
          theater
            ? 'flex min-h-0 flex-1 items-center justify-center'
            : undefined
        }
      >
        <div className="clip-frame relative w-full" style={gate.frame}>
          <video
            ref={videoRef}
            src={clip.videoUrl}
            poster={clip.posterImageUrl}
            title={clip.title}
            controls
            // The controls sit under the cover until the clip runs, so they are
            // kept out of the tab order rather than out of the HTML: without
            // scripting the cover is hidden and they are all there is.
            tabIndex={started ? undefined : -1}
            // The clip is meant to start on its own, so its first seconds are
            // wanted immediately — `metadata` would leave the gate empty while
            // the opening play() waits on data that was never asked for.
            preload="auto"
            playsInline
            onLoadedMetadata={(event) => {
              const { videoWidth, videoHeight } = event.currentTarget;
              if (videoWidth > 0 && videoHeight > 0) {
                setMeasured(videoWidth / videoHeight);
              }
            }}
            // Both states come from the element rather than from the click that
            // caused them, so the native controls and a clip reaching its end move
            // the spool too.
            onPlay={() => setCueing(true)}
            onError={() => {
              setCueing(false);
              setPlaying(false);
              setFailed(true);
            }}
            onPlaying={(event) => {
              // The cover is about to unmount; a keyboard that pressed it moves
              // to the player instead of being dropped at the top of the page.
              if (coverRef.current && document.activeElement === coverRef.current) {
                event.currentTarget.focus();
              }
              setCueing(false);
              setPlaying(true);
              setStarted(true);
            }}
            onPause={() => {
              setCueing(false);
              setPlaying(false);
            }}
            onEnded={() => setPlaying(false)}
            className="h-full w-full bg-black"
          />

          {/* Up until the clip first runs, whatever the reason it has not. Once it
            has, the native controls own starting and stopping it. */}
          <noscript>
            <style>{'.clip-cover { display: none !important; }'}</style>
          </noscript>
          {!started ? (
            <button
              ref={coverRef}
              type="button"
              onClick={start}
              aria-busy={cueing}
              className="clip-cover absolute inset-0 flex items-center justify-center bg-black"
              aria-label={`Play ${clip.title}`}
            >
              {clip.posterImageUrl ? (
                // Plain <img>: video assets are served straight from R2 — see
                // SpritePreview. Contained, as the video is: a cover need not
                // share its clip's shape, and cropping one cuts into its title.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={clip.posterImageUrl}
                  alt=""
                  className="absolute inset-0 h-full w-full object-contain"
                />
              ) : null}
              <span
                className={`relative flex h-16 w-16 items-center justify-center rounded-full border border-gold/70 bg-ink/60 pl-1 text-xl text-gold transition hover:bg-ink/80 ${cueing ? 'opacity-60 motion-safe:animate-pulse' : ''}`}
              >
                ▶
              </span>
              {failed ? (
                <span
                  role="status"
                  className="absolute inset-x-0 bottom-3 text-center font-mono text-xs text-gold"
                >
                  <span className="bg-ink/80 px-2 py-1">Could not load. Press to try again.</span>
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** A wide screen with a stage under it — the frame, made bigger. */
function TheaterIcon() {
  return (
    <svg
      width="14"
      height="10"
      viewBox="0 0 14 10"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="0.75"
        y="0.75"
        width="12.5"
        height="6.5"
        rx="0.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M3 9.25h8" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
