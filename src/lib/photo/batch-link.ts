import { queryString } from '@/lib/filters/parse';
import { OPEN_PHOTO_PARAM } from './lightbox-link';

/**
 * A wall narrowed to a named set of photos — the newsletter's "see them on the
 * wall" link, which should land on the photos that email was about rather than
 * on the whole library with the new ones scattered through it by colour.
 *
 * The set travels as the photo ids themselves, not as a Dispatch id to look up.
 * /stills is static and filters on the client (StillsGallery), so a lookup
 * would mean a fetch after hydration and a wall drawn in full and then cut
 * down; ids filter the array the page already holds. It also needs nothing from
 * the database at render time, so the admin's preview — rendered before any
 * Dispatch exists — links the same way the sent email does. The cost is length:
 * a cuid is 25 characters, so even a large batch is a couple of kilobytes, well
 * inside what a mail client or browser will carry.
 */

export const BATCH_PARAM = 'batch';

/**
 * The most ids a link may carry. A digest repeats the link on every thumbnail
 * as well as "see all", so a few hundred ids would put tens of kilobytes into
 * the email — past Gmail's 102 KB clip, which hides the unsubscribe footer —
 * and some link-rewriting proxies refuse URLs that long. Sixty is about 1.5 KB
 * a link. A batch larger than that is most of a wall anyway.
 */
export const MAX_BATCH_IDS = 60;

/** The ids in the URL, deduplicated; empty for no batch. */
export function parseBatch(params: URLSearchParams): string[] {
  const raw = params.get(BATCH_PARAM);
  if (!raw) return [];
  return [...new Set(raw.split(',').map((id) => id.trim()).filter(Boolean))];
}

/**
 * The wall showing only `ids`, with `open` opened in the lightbox on arrival —
 * so a thumbnail in the email lands on its photo with the lightbox stepping
 * through the batch, not through the whole library. Ids are cuids, but are
 * encoded one by one anyway; the comma stays a comma, as it does when the wall
 * rewrites the URL later (queryString).
 */
export function batchHref(site: string, ids: string[], open?: string): string {
  // Past the cap the link is the plain wall, which still opens `open`.
  const params =
    ids.length && ids.length <= MAX_BATCH_IDS
      ? [`${BATCH_PARAM}=${ids.map(encodeURIComponent).join(',')}`]
      : [];
  if (open) params.push(`${OPEN_PHOTO_PARAM}=${encodeURIComponent(open)}`);
  return params.length ? `${site}/stills?${params.join('&')}` : `${site}/stills`;
}

/** The query string with the batch dropped, `?` included when anything is left. */
export function withoutBatch(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(BATCH_PARAM);
  const query = queryString(params);
  return query ? `?${query}` : '';
}

/**
 * The photos in the batch, or all of them when the URL names no batch — or
 * names one none of whose photos are still on the wall (deleted, or back to
 * draft), where an empty wall would be a dead end and the whole one is the
 * honest fallback.
 */
export function photosInBatch<T extends { id: string }>(photos: T[], ids: string[]): T[] {
  if (!ids.length) return photos;
  const wanted = new Set(ids);
  const matched = photos.filter((photo) => wanted.has(photo.id));
  return matched.length ? matched : photos;
}
