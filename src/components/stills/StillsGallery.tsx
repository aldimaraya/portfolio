'use client';

import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useWallLikes } from '@/components/engagement/useEngagement';
import { FilterBar } from '@/components/site/FilterBar';
import { PageHold } from '@/components/site/PageHold';
import { PolaroidWall } from './PolaroidWall';
import type { PolaroidPhoto } from './Polaroid';
import { filterPhotos, optionsFromPhotos } from '@/lib/filters/apply';
import { facetCounts, facetTotals } from '@/lib/filters/facets';
import { parseFilters } from '@/lib/filters/parse';
import { parseSeed, parseSort, sortPhotosForWall } from '@/lib/color/sort';
import { OPEN_PHOTO_PARAM, withoutOpenPhoto } from '@/lib/photo/lightbox-link';
import { parseBatch, photosInBatch, withoutBatch } from '@/lib/photo/batch-link';

export interface GalleryPhoto extends PolaroidPhoto {
  /** Tag names, needed here because filtering no longer happens in SQL. */
  tags: string[];
}

/**
 * Owns the filtered view of the wall.
 *
 * Filtering runs here rather than in the page query for two reasons. The page
 * gets to be statically rendered — reading `searchParams` on the server would
 * make it dynamic, and a photography site should come off the CDN. And a chip
 * click stops being a server round-trip: every photo is already in the browser
 * because the wall needs them all to pack its rows, so narrowing is a filter over
 * an array the client is holding.
 *
 * The URL stays the source of truth, so a filtered wall is still a shareable link
 * and the back button still steps through filter changes.
 */
export function StillsGallery({ photos: library }: { photos: GalleryPhoto[] }) {
  const searchParams = useSearchParams();

  // A newsletter link names the photos it was about (lib/photo/batch-link.ts).
  // Everything below — facets included — works within that set, so the filters
  // offer only what the batch can show, and the lightbox steps through it alone.
  const batchIds = useMemo(
    () => parseBatch(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const photos = useMemo(() => photosInBatch(library, batchIds), [library, batchIds]);
  const inBatch = photos !== library;
  // What FilterBar carries through its URL changes: the batch only when it
  // matched something, so a dead one is not passed along by every chip.
  const batch = inBatch ? batchIds : [];

  const filters = useMemo(
    () => parseFilters(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );

  // From the whole library — or the batch, when there is one — and never from
  // the filtered subset: a chip must not vanish from under the cursor that just
  // clicked it.
  const options = useMemo(() => optionsFromPhotos(photos), [photos]);
  const totals = useMemo(() => facetTotals(photos), [photos]);
  const counts = useMemo(() => facetCounts(photos, filters), [photos, filters]);

  const sort = useMemo(() => parseSort(searchParams.get('sort')), [searchParams]);
  const seed = useMemo(() => parseSeed(searchParams.get('seed')), [searchParams]);

  // Likes are not in the static HTML (see useEngagement), so the popular order
  // has to wait for them. The wall is held until they arrive rather than drawn
  // newest-first and re-sorted: the lightbox tracks its photo by position, and
  // a wall that re-packed under an open photo would swap it for another.
  const likes = useWallLikes(sort === 'popular');
  const waiting = sort === 'popular' && !likes;

  // Sorting joins filtering on the client for the same reason: the page arrives
  // already holding every photo, so re-ordering is an array operation, not a
  // re-render of the wall from the server.
  const visible = useMemo(
    () => sortPhotosForWall(filterPhotos(photos, filters), sort, seed, likes),
    [photos, filters, sort, seed, likes],
  );

  // Back from an edit that was opened in the lightbox. The wall opens the photo
  // during this same render; the request is then dropped from the URL — through
  // the History API, like FilterBar's changes, so it costs no server round-trip —
  // or a reload after closing the lightbox would open it all over again. Not
  // while the wall is held for its likes: the wall is not mounted to open it yet.
  const openPhotoId = searchParams.get(OPEN_PHOTO_PARAM);
  useEffect(() => {
    if (!openPhotoId || waiting) return;
    const { pathname, search, hash } = window.location;
    window.history.replaceState(null, '', `${pathname}${withoutOpenPhoto(search)}${hash}`);
  }, [openPhotoId, waiting]);

  // A batch none of whose photos are left falls back to the whole wall; drop it
  // from the URL too, so the address bar does not claim a narrowing that is not
  // shown — and a link copied from it does not start narrowing again if one of
  // those photos comes back.
  const deadBatch = batchIds.length > 0 && !inBatch;
  useEffect(() => {
    if (!deadBatch) return;
    const { pathname, search, hash } = window.location;
    window.history.replaceState(null, '', `${pathname}${withoutBatch(search)}${hash}`);
  }, [deadBatch]);

  function showWholeWall() {
    const { pathname, search, hash } = window.location;
    window.history.pushState(null, '', `${pathname}${withoutBatch(search)}${hash}`);
  }

  return (
    <>
      {inBatch ? (
        <p className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono text-xs tracking-[0.06em] text-ash uppercase">
          <span>
            <span className="text-gold">{photos.length}</span>{' '}
            {photos.length === 1 ? 'photo' : 'photos'} from the newsletter
          </span>
          <button
            type="button"
            onClick={showWholeWall}
            className="min-h-11 uppercase underline decoration-hairline underline-offset-4 transition hover:text-bone sm:min-h-0"
          >
            See the whole wall
          </button>
        </p>
      ) : null}
      <FilterBar
        options={options}
        counts={counts}
        totals={totals}
        active={filters}
        sort={sort}
        seed={seed}
        batch={batch}
      />
      {/* PageHold keeps the progress bar running through the wait. */}
      {waiting ? <PageHold /> : <PolaroidWall photos={visible} openPhotoId={openPhotoId} />}
    </>
  );
}
