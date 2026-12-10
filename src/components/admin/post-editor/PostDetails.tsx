'use client';

import { useRef, useState, type ReactNode } from 'react';
import { MAX_DESCRIPTION_LENGTH, type CoverFocus, type CoverRef } from '@/lib/post/content';
import { SEARCH_DESCRIPTION_LENGTH } from '@/lib/post/excerpt';
import { focusPosition, type ResolvedImage } from '@/lib/post/media';

/** A photo the cover could be, with a small copy to draw it by. */
export interface CoverChoice {
  key: string;
  ref: CoverRef;
  url: string;
}

/**
 * What is about the post as a whole rather than any one section, under its
 * title: the address, where it is filed (PostFiling, passed in) and its cover.
 * It used to share the outline with the sections and crowded them; here it is
 * read once, where the post starts.
 *
 * The cover is picked here as well as with the tray's Make cover — a tap on it
 * opens the post's photos, those placed in it first, in reading order, then the
 * rest of its uploads, after a tile that uploads a new one from the device — and framed here by dragging it, in the square the
 * journal list and the newsletter crop it to (CoverCrop). No way back to "the
 * first photo" beyond picking it: the default moved under a post as its photos
 * did, which is not what anyone framing a cover wants.
 */
export function PostDetails({
  slug,
  draft,
  filing,
  cover,
  coverKey,
  coverChoices,
  onCover,
  onUploadCover,
  onFocus,
  description,
  onDescription,
  fallbackDescription,
}: {
  slug: string;
  draft: boolean;
  filing: ReactNode;
  /** The cover as drawn, its focus included where one is set. */
  cover: ResolvedImage | null;
  /** Which choice is the cover now, picked or not. */
  coverKey: string | null;
  coverChoices: CoverChoice[];
  onCover: (ref: CoverRef) => void;
  /** Opens the device's picker for a new photo that becomes the cover once uploaded. */
  onUploadCover: () => void;
  /** A new crop for the cover shown, which picks it if it was only the default. */
  onFocus: (focus: CoverFocus | undefined) => void;
  /** The description written for search results, or '' for the post's opening. */
  description: string;
  onDescription: (description: string) => void;
  /** What search shows when none is written, offered as the placeholder. */
  fallbackDescription: string;
}) {
  const [choosing, setChoosing] = useState(false);
  const length = description.trim().length;

  return (
    <div className="editor-details">
      <p className="editor-slug">
        /journal/{slug}
        <span>{draft ? ' · still a draft, so this follows the title' : ' · fixed on publish, so links keep working'}</span>
      </p>
      {filing}
      <div className="editor-details-row editor-details-row--cover">
        <span className="editor-details-label">Cover</span>
        <div className="editor-filing-field">
          {cover ? (
            <div className="editor-details-cover">
              <CoverCrop
                key={cover.url}
                image={cover}
                choosing={choosing}
                onChoose={() => setChoosing((open) => !open)}
                onFocus={onFocus}
              />
              <span className="editor-muted">Tap to change, drag to reframe.</span>
            </div>
          ) : (
            <button type="button" className="editor-button editor-button--gold" onClick={onUploadCover}>
              Upload a cover
            </button>
          )}
          {choosing ? (
            <ul className="editor-cover-choices" aria-label="Photos to choose the cover from">
              <li>
                <button
                  type="button"
                  className="editor-cover-upload"
                  aria-label="Upload a new photo as the cover"
                  onClick={() => {
                    onUploadCover();
                    setChoosing(false);
                  }}
                >
                  +
                </button>
              </li>
              {coverChoices.map((choice) => (
                <li key={choice.key}>
                  <button
                    type="button"
                    aria-pressed={choice.key === coverKey}
                    onClick={() => {
                      // Picking the cover again would drop its framing.
                      if (choice.key !== coverKey) onCover(choice.ref);
                      setChoosing(false);
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- the tray's small copy */}
                    <img src={choice.url} alt="" loading="lazy" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {/* What Google shows under the title, and a link preview too. Optional:
          left blank, the post's opening stands in, which is what the
          placeholder shows — so it is clear what is being replaced. */}
      <div className="editor-details-row editor-details-row--cover">
        <label className="editor-details-label" htmlFor="post-search-description">
          Search
        </label>
        <div className="editor-filing-field">
          <textarea
            id="post-search-description"
            className="editor-filing-input editor-details-description"
            rows={2}
            value={description}
            maxLength={MAX_DESCRIPTION_LENGTH}
            placeholder={fallbackDescription || 'A sentence or two on what the post is about'}
            onChange={(event) => onDescription(event.target.value.replace(/\n/g, ' '))}
          />
          <span className="editor-muted" data-over={length > SEARCH_DESCRIPTION_LENGTH ? '' : undefined}>
            {length
              ? `${length} / ${SEARCH_DESCRIPTION_LENGTH} — Google cuts it around there.`
              : 'What Google shows under the title. Blank uses the opening above.'}
          </span>
        </div>
      </div>
    </div>
  );
}

const CENTRE: CoverFocus = { x: 50, y: 50 };
/** An arrow key's step, in percent of the overflow; with Shift, a bigger one. */
const NUDGE = 2;
const NUDGE_SHIFT = 10;

/** How far a press may wander, in px, and still be a tap rather than a drag. */
const TAP_SLOP = 4;

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/**
 * The cover in the square the public side crops it to, dragged to reframe.
 * object-fit: cover leaves the photo overhanging the box on one axis, and
 * object-position's percentage is a share of that overhang — so a drag of d
 * pixels is d / overhang of the range, reversed, since the photo follows the
 * pointer and the window moves the other way. The overhang is measured off
 * the rendered box and the image's own size, so it holds at any box size.
 *
 * A press that does not travel is a tap, and opens the photos to choose from.
 * The crop is held here while dragging and handed up once, on release: every
 * pointer move through the editor's state would re-serialise the post.
 */
function CoverCrop({
  image,
  choosing,
  onChoose,
  onFocus,
}: {
  image: ResolvedImage;
  choosing: boolean;
  onChoose: () => void;
  onFocus: (focus: CoverFocus | undefined) => void;
}) {
  const [live, setLive] = useState<CoverFocus | null>(null);
  const drag = useRef<{ x: number; y: number; from: CoverFocus; overX: number; overY: number } | null>(null);
  // Set once a press has travelled past TAP_SLOP, so its click is not a tap.
  const dragged = useRef(false);
  const focus = live ?? image.focus ?? CENTRE;

  return (
    <button
      type="button"
      className="editor-cover-crop"
      aria-label={`Change the cover. Framed ${Math.round(focus.x)}% across and ${Math.round(focus.y)}% down; arrow keys move it.`}
      aria-expanded={choosing}
      data-dragging={live ? '' : undefined}
      onPointerDown={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const img = event.currentTarget.querySelector('img');
        if (!img?.naturalWidth || !img.naturalHeight) return;
        const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
        event.currentTarget.setPointerCapture(event.pointerId);
        dragged.current = false;
        drag.current = {
          x: event.clientX,
          y: event.clientY,
          from: focus,
          overX: img.naturalWidth * scale - box.width,
          overY: img.naturalHeight * scale - box.height,
        };
      }}
      onPointerMove={(event) => {
        const at = drag.current;
        if (!at) return;
        if (!dragged.current && Math.hypot(event.clientX - at.x, event.clientY - at.y) < TAP_SLOP) return;
        dragged.current = true;
        const along = (delta: number, over: number, from: number) => (over > 0.5 ? clamp(from - (delta / over) * 100) : from);
        setLive({
          x: along(event.clientX - at.x, at.overX, at.from.x),
          y: along(event.clientY - at.y, at.overY, at.from.y),
        });
      }}
      onPointerUp={() => {
        drag.current = null;
        if (live) onFocus(live);
        setLive(null);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setLive(null);
      }}
      onClick={() => {
        // A drag ends in a click too; only a press that stayed put is a tap.
        if (dragged.current) dragged.current = false;
        else onChoose();
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? NUDGE_SHIFT : NUDGE;
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        onFocus({ x: clamp(focus.x + move[0]), y: clamp(focus.y + move[1]) });
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the tray's small copy, drawn as the list crops it */}
      <img src={image.url} alt="" draggable={false} style={{ objectPosition: focusPosition(focus) }} />
    </button>
  );
}
