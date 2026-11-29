'use client';

import Image from 'next/image';
import { useState } from 'react';
import { MAX_PHOTO_THUMBNAILS } from '@/lib/newsletter/digest';
import { featuredIds } from '@/lib/newsletter/layout';
import { isNoop, nearestBox } from '@/lib/video/board';
import type { QueueItem } from './BatchQueue';

/**
 * The stills section as a contact sheet rather than a list: a batch is often
 * dozens of frames, and a row each made it a long scroll to see what was going
 * out. The email only has room for a few thumbnails, so those get their own
 * strip at the top — numbered, in the order the email shows them — and the rest
 * sit under it, counted in the email's "See all" link. Drag a tile anywhere
 * (or ⌥← ⌥→ on it), or use its button to bring it to the front.
 */
export function StillsGrid({
  items,
  included,
  onToggle,
  onMove,
}: {
  items: QueueItem[];
  included: (item: QueueItem) => boolean;
  onToggle: (item: QueueItem, included: boolean) => void;
  /** Indices as board.ts counts them: `to` is a gap in the list before the move. */
  onMove: (from: number, to: number) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  // The tile pointed at and which side of it, rather than a bare gap: the gap
  // either side of a row break is one number but two places on screen, and the
  // gold line belongs on the tile under the pointer, not the next row's first.
  const [over, setOver] = useState<Target | null>(null);

  const featured = featuredIds(items, included, MAX_PHOTO_THUMBNAILS);
  // The fold sits after the last shown still, so a held or deleted tile below it
  // is not dragged up among the shown ones by the layout alone.
  let fold = -1;
  items.forEach((item, index) => {
    if (featured.has(item.id)) fold = index;
  });
  const below = items.length - fold - 1;
  const counted = items.filter((item, index) => index > fold && item.state === 'live' && included(item)).length;
  const draggable = items.length > 1;

  function endDrag() {
    setDragging(null);
    setOver(null);
  }

  const gapOf = (target: Target) => (target.side === 'before' ? target.index : target.index + 1);
  const moves = (target: Target | null): target is Target =>
    dragging !== null && target !== null && !isNoop({ group: 0, index: dragging }, { group: 0, index: gapOf(target) });

  /** The tile nearest the pointer, and the half of it the pointer is on. */
  function targetAt(event: React.DragEvent<HTMLUListElement>): Target | null {
    const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-tile]')];
    const boxes = tiles.map((tile) => tile.getBoundingClientRect());
    const nearest = nearestBox(boxes, event.clientX, event.clientY);
    if (nearest === -1) return null;
    const box = boxes[nearest];
    const side = event.clientX < box.left + box.width / 2 ? 'before' : 'after';
    return { index: Number(tiles[nearest].dataset.tile), side };
  }

  /**
   * One handler for the whole grid, so tiles, gutters and padding all agree.
   * The two headings are named targets: the top one means the front, the fold
   * means the last thumbnail slot.
   */
  function targetFor(event: React.DragEvent<HTMLUListElement>): Target | null {
    const role = (event.target as HTMLElement).closest<HTMLElement>('[data-drop]')?.dataset.drop;
    if (role === 'front') return items.length ? { index: 0, side: 'before' } : null;
    // A full strip takes the last slot, bumping its holder behind the fold; one
    // with room takes the next slot. Either way the drop ends up shown.
    if (role === 'fold') return { index: fold, side: featured.size >= MAX_PHOTO_THUMBNAILS ? 'before' : 'after' };
    return targetAt(event);
  }

  const marked = moves(over) ? over : null;

  return (
    <ul
      className="grid grid-cols-3 gap-1.5 p-3 sm:grid-cols-4 md:grid-cols-6 md:px-5 lg:grid-cols-8"
      onDragOver={(event) => {
        if (dragging === null) return;
        event.preventDefault();
        const target = targetFor(event);
        if (target?.index !== over?.index || target?.side !== over?.side) setOver(target);
      }}
      onDrop={(event) => {
        event.preventDefault();
        const target = targetFor(event);
        if (dragging !== null && moves(target)) onMove(dragging, gapOf(target));
        endDrag();
      }}
    >
      {featured.size ? (
        <li data-drop="front" className="col-span-full flex items-baseline gap-2 pb-0.5 text-xs text-ash">
          <span className="text-gold">In the email</span>
          <span>
            {featured.size} of {MAX_PHOTO_THUMBNAILS} thumbnails
          </span>
        </li>
      ) : null}
      {items.map((item, index) => {
        const isFeatured = featured.has(item.id);
        const tile = (
          <StillTile
            key={item.id}
            item={item}
            included={included(item)}
            rank={isFeatured ? [...featured].indexOf(item.id) + 1 : null}
            draggable={draggable}
            dimmed={dragging === index}
            marker={marked?.index === index ? marked.side : null}
            onToggle={onToggle}
            action={index > 0 ? { label: 'Move to the front', run: () => onMove(index, 0) } : null}
            onNudge={(delta) => {
              const gap = delta < 0 ? index - 1 : index + 2;
              if (gap >= 0 && gap <= items.length) onMove(index, gap);
            }}
            index={index}
            onDragStart={() => setDragging(index)}
            onDragEnd={endDrag}
          />
        );
        if (index !== fold || !below) return tile;
        return [
          tile,
          <li
            key="fold"
            data-drop="fold"
            className="col-span-full mt-2 flex flex-wrap items-baseline gap-x-2 border-t border-white/8 pt-3 pb-0.5 text-xs text-ash"
          >
            <span className="text-bone">Behind “See all”</span>
            <span>
              {counted
                ? `${counted} more — counted in the email, not shown. Bring one forward to swap it in.`
                : 'Nothing here goes out.'}
            </span>
          </li>,
        ];
      })}
    </ul>
  );
}

/** A left-out still, in the same shape, so the grid and the left-out list read alike. */
export function SkippedStills({
  items,
  included,
  onToggle,
}: {
  items: QueueItem[];
  included: (item: QueueItem) => boolean;
  onToggle: (item: QueueItem, included: boolean) => void;
}) {
  return (
    <ul className="grid grid-cols-3 gap-1.5 p-3 sm:grid-cols-4 md:grid-cols-6 md:px-5 lg:grid-cols-8">
      {items.map((item) => (
        <StillTile key={item.id} item={item} included={included(item)} rank={null} onToggle={onToggle} action={null} />
      ))}
    </ul>
  );
}

interface Target {
  index: number;
  side: 'before' | 'after';
}

const TILE_BUTTON =
  'flex size-7 items-center justify-center rounded-md bg-black/70 text-bone backdrop-blur-sm transition hover:bg-black';

function StillTile({
  item,
  included,
  rank,
  draggable = false,
  dimmed = false,
  marker = null,
  action,
  index,
  onToggle,
  onNudge,
  onDragStart,
  onDragEnd,
}: {
  item: QueueItem;
  included: boolean;
  /** Its place among the email's thumbnails, or null when it is not one of them. */
  rank: number | null;
  draggable?: boolean;
  dimmed?: boolean;
  marker?: 'before' | 'after' | null;
  action: { label: string; run: () => void } | null;
  onToggle: (item: QueueItem, included: boolean) => void;
  onNudge?: (delta: -1 | 1) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  /** Its place in the queue, for the grid's drop targeting; none in the left-out list. */
  index?: number;
}) {
  const title = item.title || 'Untitled';
  const missing = item.state === 'missing';
  const goes = included && item.state === 'live';
  // Deleted and drafted first: they say why a tile cannot go, which "Left out" alone would hide.
  const status = missing ? 'Deleted' : item.state === 'held' ? 'Back in draft' : !included ? 'Left out' : null;
  return (
    <li
      draggable={draggable}
      tabIndex={onNudge ? 0 : undefined}
      aria-label={`${title}${rank ? `, thumbnail ${rank} in the email` : ''}${status ? `, ${status.toLowerCase()}` : ''}`}
      title={title}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      data-tile={index}
      onKeyDown={(event) => {
        if (!onNudge || !event.altKey || event.target !== event.currentTarget) return;
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          onNudge(-1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          onNudge(1);
        }
      }}
      className={`group relative aspect-square overflow-hidden rounded-sm bg-black outline-none focus-visible:ring-2 focus-visible:ring-gold ${
        rank ? 'ring-1 ring-gold/70' : ''
      } ${draggable ? 'md:cursor-grab' : ''} ${dimmed ? 'opacity-30' : ''}`}
      style={{ backgroundColor: item.thumb?.color ?? undefined }}
    >
      {item.thumb ? (
        <Image
          src={item.thumb.url}
          alt=""
          fill
          sizes="(min-width: 1024px) 12vw, (min-width: 768px) 16vw, (min-width: 640px) 25vw, 33vw"
          draggable={false}
          className={`object-cover transition ${goes ? (rank ? '' : 'opacity-75 group-hover:opacity-100') : 'opacity-35 grayscale'}`}
        />
      ) : null}

      {marker ? (
        <span
          aria-hidden="true"
          className={`absolute inset-y-0 w-[3px] bg-gold ${marker === 'before' ? 'left-0' : 'right-0'}`}
        />
      ) : null}

      {rank ? (
        <span className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-gold font-mono text-[10px] font-semibold text-black tabular-nums">
          {rank}
        </span>
      ) : null}
      {status ? (
        <span
          // Bottom corner, clear of the buttons; the hover caption covers it, which is fine.
          className={`absolute bottom-1 left-1 rounded-xs bg-black/75 px-1.5 py-0.5 text-[10px] ${
            included ? 'text-amber-400' : 'text-ash'
          }`}
        >
          {status}
        </span>
      ) : null}

      {/* Always there on a touch screen, which has no hover to reveal them. */}
      <span className="absolute top-1 right-1 flex gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        {action && goes ? (
          <button
            type="button"
            aria-label={`${action.label}: ${title}`}
            title={action.label}
            onClick={action.run}
            className={TILE_BUTTON}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
            </svg>
          </button>
        ) : null}
        {/* Deleted content is dropped by the next run whatever is ticked. */}
        {missing ? null : (
          <button
            type="button"
            aria-label={included ? `Leave out ${title}` : `Put back ${title}`}
            title={included ? 'Leave out' : 'Put back'}
            onClick={() => onToggle(item, !included)}
            className={TILE_BUTTON}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={included ? 'M6 6l12 12M18 6L6 18' : 'M12 5v14M5 12h14'} />
            </svg>
          </button>
        )}
      </span>

      <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/85 to-transparent px-1.5 pt-4 pb-1 text-[11px] text-bone opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
        {title}
      </span>
    </li>
  );
}
