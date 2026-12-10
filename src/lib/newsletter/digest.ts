import { NEWSLETTER_NAME, SITE_NAME } from '@/lib/site';
import { formatTakenAt } from '@/lib/photo/date';
import { justifyRows } from '@/lib/photo/justify';
import { batchHref } from '@/lib/photo/batch-link';
import { chosenKinds, KIND_LABELS, type ContentKind, type Preferences } from './kinds';
import { messageParagraphs, sectionOrder } from './layout';
import { focusPosition, type CoverFocus } from '@/lib/post/media';

/**
 * The emails themselves, as plain strings. Pure — no database, no env — so the
 * admin can render the exact digest a subscriber would get as a preview, and
 * the tests can pin the markup without a provider in the loop.
 *
 * Every value that came from the database goes through `escapeHtml`: titles and
 * locations are typed into the admin, and an email client is a renderer too.
 */

export interface DigestPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  /** The post's cover (lib/post/media.ts coverImage); null for a post with no photos. */
  cover?: { url: string; width: number; height: number; alt: string; focus?: CoverFocus } | null;
}

export interface DigestClip {
  id: string;
  title: string;
  description: string;
  posterImageUrl: string;
}

export interface DigestPhoto {
  id: string;
  imageUrl: string;
  title: string;
  location: string;
  /** Stored pixel size — only the ratio matters, for the justified rows. */
  width: number;
  height: number;
  /** Null for the photos whose capture date was never known — see Photo.takenAt. */
  takenAt: Date | null;
}

export interface DigestContent {
  journal: DigestPost[];
  motion: DigestClip[];
  stills: DigestPhoto[];
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** Thumbnails shown for a batch of photos; the rest are counted, not shown. */
export const MAX_PHOTO_THUMBNAILS = 6;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The batch narrowed to what one subscriber asked for. */
export function contentFor(content: DigestContent, prefs: Preferences): DigestContent {
  return {
    journal: prefs.journal ? content.journal : [],
    motion: prefs.motion ? content.motion : [],
    stills: prefs.stills ? content.stills : [],
  };
}

export function isEmpty(content: DigestContent): boolean {
  return !content.journal.length && !content.motion.length && !content.stills.length;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * Specific when the batch is one thing — the title is the most persuasive word
 * available — and a count of each when it is a mix.
 */
export function digestSubject(content: DigestContent): string {
  const { journal, motion, stills } = content;
  const kinds = [journal, motion, stills].filter((items) => items.length > 0).length;

  if (kinds === 1) {
    if (journal.length === 1) return `New in the journal: ${journal[0].title}`;
    if (journal.length) return `${journal.length} new journal posts`;
    if (motion.length === 1) return `New clip: ${motion[0].title}`;
    if (motion.length) return `${motion.length} new clips`;
    return `${plural(stills.length, 'new photo', 'new photos')} on the wall`;
  }

  const parts = [
    journal.length ? plural(journal.length, 'journal post', 'journal posts') : '',
    motion.length ? plural(motion.length, 'clip', 'clips') : '',
    stills.length ? plural(stills.length, 'photo', 'photos') : '',
  ].filter(Boolean);
  return `New on ${NEWSLETTER_NAME}: ${joinList(parts)}`;
}

/**
 * Photos and posters are stored at full size on R2, and a digest of six of them
 * would be tens of megabytes in someone's inbox. The site's own image optimiser
 * serves a small copy instead. 640 is one of next/image's default widths and 75
 * its default quality — anything off those lists is refused.
 */
export function emailImageUrl(site: string, source: string): string {
  return `${site}/_next/image?url=${encodeURIComponent(source)}&w=640&q=75`;
}

/**
 * Every stills link in an email lands on the wall narrowed to that email's
 * photos (lib/photo/batch-link.ts) — the whole batch, not just the thumbnails
 * shown, since "see all 14" has to mean all 14. Past MAX_BATCH_IDS the links
 * fall back to the plain wall, so the email stays small enough not to be clipped.
 */
export function stillsLink(site: string, photos: DigestPhoto[], open?: string): string {
  return batchHref(site, photos.map((photo) => photo.id), open);
}

// Email clients strip <style> blocks unevenly, so everything is inline and laid
// out with tables. The palette is the site's printed-mat pair (globals.css
// --color-mat / --color-matink / --color-matmeta): a dark email is at the mercy
// of each client's dark-mode inversion, a light one mostly is not.
const INK = '#24242a';
const META = '#7a6323';
const PAPER = '#f2efe6';
const RULE = '#dcd6c6';
const SANS = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

function sectionHeading(label: string): string {
  return `<tr><td style="padding:28px 0 8px;font:600 11px/1.4 ${SANS};letter-spacing:0.18em;text-transform:uppercase;color:${META};border-bottom:1px solid ${RULE};">${escapeHtml(label)}</td></tr>`;
}

function postText(href: string, post: DigestPost, compact: boolean): string {
  // Beside a thumbnail the text column is under 250px on a phone, where the
  // full-width 20px title would wrap a word per line.
  const [title, body] = compact ? [17, 14] : [20, 15];
  return `<a href="${href}" style="font:600 ${title}px/1.3 ${SERIF};color:${INK};text-decoration:none;">${escapeHtml(post.title)}</a>
  ${post.excerpt ? `<p style="margin:6px 0 0;font:${body}px/1.55 ${SERIF};color:${INK};">${escapeHtml(post.excerpt)}</p>` : ''}
  <p style="margin:8px 0 0;font:13px/1.4 ${SANS};"><a href="${href}" style="color:${META};">Read the post →</a></p>`;
}

/**
 * A post with a cover gets it as a square thumbnail beside the text: a
 * full-column cover was a screen of one picture before the reader reached a
 * word, and at its own ratio a portrait stood twice as tall as a landscape. A
 * post with no photos keeps the column to itself.
 *
 * Square means cropping, and there is nothing to crop with: next/image only
 * resizes, the media host has no transform endpoint, and Gmail ignores
 * object-fit (a squashed photo is worse than an uncropped one). So the photo is
 * the background of a fixed square — background-size:cover, which Gmail and
 * Apple Mail honour — under a link the size of the box. Desktop Outlook drops
 * background images and shows the RULE-coloured square instead, which is a
 * blank tile rather than a broken row. Fixed pixels, not a percentage: the box
 * has no image inside to give it a height.
 */
const POST_THUMB_SIZE = 120;
/** A spacer cell rather than padding: desktop Outlook adds padding to a cell's width attribute. */
const POST_THUMB_GAP = 14;

/**
 * A URL made safe inside CSS `url('…')`: encodeURIComponent leaves `'`, `(` and
 * `)` alone, and any of them would end the value early. Percent-encoded they
 * fetch the same resource.
 */
export function cssUrl(src: string): string {
  return src.replace(/['()]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Longhands only, with the image in its own background-image: Gmail drops a
 * `background` shorthand it cannot parse whole — the `center / cover` size
 * syntax among them — and the image would go with it.
 */
function squareThumb(href: string, src: string, label: string, focus: CoverFocus | undefined): string {
  const size = POST_THUMB_SIZE;
  const url = escapeHtml(cssUrl(src));
  // The crop set in the editor, as the journal list draws it.
  const position = focusPosition(focus);
  return `<table role="presentation" width="${size}" cellpadding="0" cellspacing="0" style="width:${size}px;"><tr><td width="${size}" height="${size}" background="${url}" bgcolor="${RULE}" style="width:${size}px;height:${size}px;background-color:${RULE};background-image:url('${url}');background-size:cover;background-position:${position};background-repeat:no-repeat;"><a href="${href}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" style="display:block;width:${size}px;height:${size}px;text-decoration:none;">&nbsp;</a></td></tr></table>`;
}

function postRows(site: string, images: string, posts: DigestPost[]): string {
  return posts
    .map((post) => {
      const href = escapeHtml(`${site}/journal/${encodeURIComponent(post.slug)}`);
      const { cover } = post;
      if (!cover || cover.width <= 0 || cover.height <= 0) {
        return `<tr><td style="padding:16px 0 0;">
  ${postText(href, post, false)}
</td></tr>`;
      }
      return `<tr><td style="padding:16px 0 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;"><tr>
  <td width="${POST_THUMB_SIZE}" style="width:${POST_THUMB_SIZE}px;vertical-align:top;">${squareThumb(href, emailImageUrl(images, cover.url), cover.alt || post.title, cover.focus)}</td>
  <td width="${POST_THUMB_GAP}" style="width:${POST_THUMB_GAP}px;font-size:0;line-height:0;">&nbsp;</td>
  <td style="vertical-align:top;">
  ${postText(href, post, true)}
  </td>
  </tr></table>
</td></tr>`;
    })
    .join('\n');
}

/**
 * A clip's poster as a full-column image was a whole screen per clip, so two
 * clips pushed the photos below the fold. Each clip is now a list row — poster
 * beside its title — so the whole email reads at a glance; the clip itself is
 * one click away. Percentages, so a phone keeps the row side by side.
 */
const CLIP_THUMB_WIDTH = 200;
const CLIP_THUMB_PERCENT = 36;

function clipRows(site: string, images: string, clips: DigestClip[]): string {
  return clips
    .map((clip) => {
      const href = escapeHtml(`${site}/films/${encodeURIComponent(clip.id)}`);
      return `<tr><td style="padding:16px 0 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;"><tr>
  <td width="${CLIP_THUMB_PERCENT}%" style="padding:0 14px 0 0;vertical-align:top;"><a href="${href}"><img src="${escapeHtml(emailImageUrl(images, clip.posterImageUrl))}" alt="${escapeHtml(clip.title)}" width="${CLIP_THUMB_WIDTH}" style="display:block;width:100%;height:auto;border:0;"></a></td>
  <td style="vertical-align:top;">
  <a href="${href}" style="display:block;font:600 15px/1.3 ${SANS};color:${INK};text-decoration:none;">${escapeHtml(clip.title)}</a>
  ${clip.description ? `<div style="margin-top:3px;font:13px/1.45 ${SANS};color:${INK};">${escapeHtml(clip.description)}</div>` : ''}
  <div style="margin-top:6px;font:12px/1.4 ${SANS};"><a href="${href}" style="color:${META};">Watch →</a></div>
  </td>
  </tr></table>
</td></tr>`;
    })
    .join('\n');
}

// The email's column, and the space between two photos. Gutters sit only
// *between* tiles, so a row's outer edges line up with the section rule above.
const ROW_WIDTH = 560;
const TILE_GAP = 8;
/** What a row aims for — the wall's rhythm, scaled to a column this narrow. */
export const ROW_TARGET_HEIGHT = 200;
/**
 * How tall a short last row may grow to fill the width. On the wall the last
 * row stays at the target so a lone panorama does not tower over the rows above
 * it; in an email there are only a handful of photos, and a half-empty last row
 * reads as a layout fault. A row that would need to be taller than this to fill
 * the width — one portrait on its own — stops here and is left short: stretched
 * to 560px wide it would be most of a phone screen of one photo.
 */
export const ROW_MAX_HEIGHT = 380;

export interface PhotoTile {
  photo: DigestPhoto;
  /** Image size in px at full column width. */
  width: number;
  height: number;
  /** The tile's share of the row, its gutters included, for a table cell's width. */
  percent: number;
  /** Gutter on each side: none at the row's outer edges. */
  padLeft: number;
  padRight: number;
}

/**
 * The wall's justified rows (lib/photo/justify.ts) laid out for the email:
 * every photo in a row shares one height, widths follow each photo's shape.
 * Computed here rather than in the client, since an email has no script, and
 * emitted as percentages so a narrow phone scales every row evenly.
 */
export function photoRows(photos: DigestPhoto[]): PhotoTile[][] {
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const rows = justifyRows(
    photos.map((photo) => ({ id: photo.id, ratio: photo.height > 0 ? photo.width / photo.height : 1 })),
    ROW_WIDTH,
    { targetHeight: ROW_TARGET_HEIGHT, gap: TILE_GAP, padding: 0 },
  );

  const last = rows[rows.length - 1];
  if (last) {
    const available = ROW_WIDTH - (last.length - 1) * TILE_GAP;
    const fitted = available / last.reduce((sum, item) => sum + item.ratio, 0);
    const height = Math.min(fitted, ROW_MAX_HEIGHT);
    rows[rows.length - 1] = last.map((item) => ({
      ...item,
      height,
      width: Math.max(1, Math.floor(item.ratio * height)),
    }));
  }

  return rows.map((row) =>
    row.map((item, index) => {
      const padLeft = index > 0 ? TILE_GAP / 2 : 0;
      const padRight = index < row.length - 1 ? TILE_GAP / 2 : 0;
      return {
        photo: byId.get(item.id)!,
        width: item.width,
        height: Math.round(item.height),
        // Floored to a tenth so a row never sums past 100% and wraps.
        percent: Math.floor(((item.width + padLeft + padRight) / ROW_WIDTH) * 1000) / 10,
        padLeft,
        padRight,
      };
    }),
  );
}

/**
 * The wall's caption order (lib/photo/caption.ts): the title leads when there
 * is one and the location drops beneath it, otherwise the location leads.
 * Camera and exposure settings are left to the site — they crowd a tile a
 * third of an email wide, and the photo link is one click away.
 */
export function photoEmailCaption(photo: DigestPhoto): { heading: string; meta: string } {
  const title = photo.title.trim();
  const meta = [title ? photo.location : '', photo.takenAt ? formatTakenAt(photo.takenAt) : '']
    .filter(Boolean)
    .join(' · ');
  return { heading: title || photo.location, meta };
}

function photoGrid(site: string, images: string, photos: DigestPhoto[]): string {
  const shown = photos.slice(0, MAX_PHOTO_THUMBNAILS);

  // One table per row, so each row sizes its own cells — a shared table would
  // force every row into the first row's column widths.
  const rows = photoRows(shown).map((row) => {
    const cells = row.map(({ photo, width, height, percent, padLeft, padRight }) => {
      const { heading, meta } = photoEmailCaption(photo);
      const href = escapeHtml(stillsLink(site, photos, photo.id));
      const alt = photo.title ? `${photo.title}, ${photo.location}` : photo.location;
      // width/height attributes for clients that ignore CSS (desktop Outlook);
      // everyone else scales by the cell's percentage.
      return `<td width="${percent}%" style="padding:0 ${padRight}px 16px ${padLeft}px;vertical-align:top;">
  <a href="${href}"><img src="${escapeHtml(emailImageUrl(images, photo.imageUrl))}" alt="${escapeHtml(alt)}" width="${width}" height="${height}" style="display:block;width:100%;height:auto;border:0;"></a>
  <a href="${href}" style="display:block;margin-top:6px;font:600 13px/1.35 ${SANS};color:${INK};text-decoration:none;">${escapeHtml(heading)}</a>
  ${meta ? `<div style="margin-top:2px;font:12px/1.4 ${SANS};color:${META};">${escapeHtml(meta)}</div>` : ''}
</td>`;
    });
    // A short last row gets an empty cell for the rest of the width: a fixed
    // table would otherwise share the leftover out and stretch the photos.
    const used = row.reduce((sum, tile) => sum + tile.percent, 0);
    if (used < 99) cells.push(`<td width="${Math.round((100 - used) * 10) / 10}%"></td>`);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;"><tr>${cells.join('')}</tr></table>`;
  });

  const more = photos.length - shown.length;
  const link =
    more > 0
      ? `See all ${photos.length} on the wall →`
      : photos.length === 1
        ? 'See it on the wall →'
        : 'See them on the wall →';
  return `<tr><td style="padding:16px 0 0;">
  ${rows.join('\n  ')}
  <p style="margin:4px 0 0;font:13px/1.4 ${SANS};"><a href="${escapeHtml(stillsLink(site, photos))}" style="color:${META};">${link}</a></p>
</td></tr>`;
}

/** The site's host, shown as a link — written out, Gmail would link it anyway. */
function siteLink(site: string, color: string): string {
  const host = site.replace(/^https?:\/\//, '');
  return `<a href="${escapeHtml(site)}" style="color:${color};">${escapeHtml(host)}</a>`;
}

function footer(manageUrl: string, prefs: Preferences, site: string): string {
  const chosen = chosenKinds(prefs).map((kind) => KIND_LABELS[kind].label);
  return `<tr><td style="padding:36px 0 0;font:12px/1.6 ${SANS};color:#6b6b72;border-top:1px solid ${RULE};">
  You're getting this because you subscribed to ${escapeHtml(joinList(chosen))} updates on ${escapeHtml(NEWSLETTER_NAME)} (${siteLink(site, '#6b6b72')}).
  One email when something new goes up, never more than that.<br>
  <a href="${escapeHtml(manageUrl)}" style="color:#6b6b72;">Change what you get, or unsubscribe</a>
</td></tr>`;
}

function shell(title: string, preheader: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;color:${INK};">
<tr><td style="font:600 13px/1.4 ${SANS};letter-spacing:0.2em;text-transform:uppercase;color:${INK};">${escapeHtml(SITE_NAME)}</td></tr>
${body}
</table>
</td></tr>
</table>
</body>
</html>`;
}

const SECTION_LABELS: Record<ContentKind, string> = {
  journal: 'Journal',
  motion: 'Films',
  stills: 'Photos',
};

export interface DigestLinks {
  /** Where links point, no trailing slash — lib/newsletter/origin.ts. */
  site: string;
  /**
   * Where images are fetched from, when that differs from `site`: outside
   * production links point at the local server, which a mail provider's image
   * proxy cannot reach. Defaults to `site`.
   */
  images?: string;
  /** This subscriber's manage page. */
  manage: string;
}

/** What the admin arranged for this email, beyond its items (lib/newsletter/layout.ts). */
export interface DigestLayout {
  /** The note above everything else; empty for none. */
  message?: string;
  /** Section order; missing kinds follow in the default order. */
  sections?: readonly ContentKind[];
}

/** The note, as paragraphs in the body's serif — it is a letter, not a caption. */
function messageRows(paragraphs: string[]): string {
  const body = paragraphs
    .map(
      (paragraph, i) =>
        `<p style="margin:${i ? 12 : 0}px 0 0;font:16px/1.6 ${SERIF};color:${INK};">${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n  ');
  return `<tr><td style="padding:24px 0 4px;">
  ${body}
</td></tr>`;
}

/**
 * One subscriber's digest. `content` must already be narrowed by `contentFor`,
 * and each list already in the order it should appear.
 */
export function renderDigest(
  content: DigestContent,
  prefs: Preferences,
  links: DigestLinks,
  layout: DigestLayout = {},
): RenderedEmail {
  const subject = digestSubject(content);
  const { site, manage } = links;
  const images = links.images ?? site;
  const message = messageParagraphs(layout.message ?? '');

  const sections: string[] = [];
  const text: string[] = [subject, ''];

  if (message.length) {
    sections.push(messageRows(message));
    text.push(message.join('\n\n'), '');
  }

  for (const kind of sectionOrder(layout.sections)) {
    if (kind === 'journal' && content.journal.length) {
      sections.push(sectionHeading(SECTION_LABELS.journal), postRows(site, images, content.journal));
      text.push(SECTION_LABELS.journal.toUpperCase());
      for (const post of content.journal) {
        text.push(`${post.title}`, post.excerpt, `${site}/journal/${post.slug}`, '');
      }
    } else if (kind === 'motion' && content.motion.length) {
      sections.push(sectionHeading(SECTION_LABELS.motion), clipRows(site, images, content.motion));
      text.push(SECTION_LABELS.motion.toUpperCase());
      for (const clip of content.motion) {
        text.push(clip.title, ...(clip.description ? [clip.description] : []), `${site}/films/${clip.id}`, '');
      }
    } else if (kind === 'stills' && content.stills.length) {
      sections.push(sectionHeading(SECTION_LABELS.stills), photoGrid(site, images, content.stills));
      text.push(SECTION_LABELS.stills.toUpperCase());
      for (const photo of content.stills.slice(0, MAX_PHOTO_THUMBNAILS)) {
        const { heading, meta } = photoEmailCaption(photo);
        text.push(meta ? `${heading} — ${meta}` : heading);
      }
      const more = content.stills.length - MAX_PHOTO_THUMBNAILS;
      if (more > 0) text.push(`…and ${more} more`);
      text.push(stillsLink(site, content.stills), '');
    }
  }

  sections.push(footer(manage, prefs, site));
  text.push('—', 'Change what you get, or unsubscribe:', manage);

  return {
    subject,
    // The inbox's preview line: the note's opening when there is one, which says
    // more than the subject repeated.
    html: shell(subject, message[0]?.replace(/\s+/g, ' ') ?? subject, sections.join('\n')),
    text: text.filter((line, i, all) => !(line === '' && all[i - 1] === '')).join('\n'),
  };
}

/** The double opt-in email. Nothing else is ever sent to an unconfirmed address. */
export function renderConfirmation(confirmUrl: string, site: string): RenderedEmail {
  const subject = `Confirm your subscription to ${NEWSLETTER_NAME}`;
  const host = site.replace(/^https?:\/\//, '');
  const body = `<tr><td style="padding:24px 0 0;font:16px/1.6 ${SANS};color:${INK};">
  Someone — hopefully you — asked to get an email at this address when something new goes up on ${escapeHtml(NEWSLETTER_NAME)} (${siteLink(site, INK)}).
</td></tr>
<tr><td style="padding:24px 0 0;">
  <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:12px 20px;background:${INK};color:${PAPER};font:600 14px/1 ${SANS};letter-spacing:0.08em;text-transform:uppercase;text-decoration:none;">Confirm subscription</a>
</td></tr>
<tr><td style="padding:24px 0 0;font:13px/1.6 ${SANS};color:#6b6b72;">
  If that wasn't you, ignore this email: nothing more will be sent, and the address is deleted in a week.
</td></tr>`;

  return {
    subject,
    html: shell(subject, 'One click to confirm.', body),
    text: [
      `Someone — hopefully you — asked to get an email at this address when something new goes up on ${NEWSLETTER_NAME} (${host}).`,
      '',
      `Confirm: ${confirmUrl}`,
      '',
      "If that wasn't you, ignore this email: nothing more will be sent, and the address is deleted in a week.",
    ].join('\n'),
  };
}
