import Image from 'next/image';
import Link from 'next/link';
import { isOptimisableUrl } from '@/lib/markdown/media';
import type { JournalEntry } from '@/lib/post/contents';
import { formatPostDate } from '@/lib/post/date';
import { topicLabel } from '@/lib/post/topics';

/** Set from next.config's `env`, which derives it from R2_PUBLIC_BASE_URL. */
const MEDIA_HOST = process.env.NEXT_PUBLIC_MEDIA_HOST ?? '';

/** Places named on an entry's line before the rest are counted instead: a long trip would otherwise wrap it. */
const PLACES_SHOWN = 3;

/**
 * The journal's contents, ruled off entry by entry with dates in the margin and
 * the post's cover as a small square at the end of the row. Shared by /journal
 * and the home page so the latest posts read as a torn-off corner of the same
 * sheet, not a second design for the same list.
 *
 * The cover is a thumbnail, never a plate: the index is read as a list of
 * titles, and a picture at any real size turns it into a gallery of one
 * photo per post. A post with no photos leaves the column empty rather than
 * pulling its text across, so the titles keep one measure down the sheet.
 */
export function PostList({
  posts,
  headingLevel = 'h2',
}: {
  posts: JournalEntry[];
  /** h3 where the list sits under a section heading of its own, as on the home page. */
  headingLevel?: 'h2' | 'h3';
}) {
  const Heading = headingLevel;
  return (
    <ul className="journal-entries">
      {posts.map((post) => (
        <li key={post.id} className="journal-entry">
          <Link href={`/journal/${post.slug}`} data-cover={post.cover ? true : undefined}>
            {/* One box on a phone, where the date sits over the title beside
                the thumbnail; display: contents on a wider sheet, where the
                two go to the margin and the text column of the grid. */}
            <div className="journal-entry-head">
              <time dateTime={post.publishedAt} className="journal-margin journal-entry-date">
                {formatPostDate(new Date(post.publishedAt))}
              </time>
              <Heading className="journal-entry-title">{post.title}</Heading>
            </div>
            <EntryLine places={post.places} topics={post.topics.map(topicLabel)} />
            {/* Capped independently of the column: at the sheet's width an
                uncapped excerpt runs past 90 characters a line. */}
            <p className="journal-entry-excerpt">{post.excerpt}</p>
            {post.cover ? (
              <span className="journal-entry-thumb">
                <Thumb src={post.cover.url} />
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EntryLine({ places, topics }: { places: string[]; topics: string[] }) {
  if (!places.length && !topics.length) return null;
  const more = places.length - PLACES_SHOWN;
  const where = places.slice(0, PLACES_SHOWN).join(', ') + (more > 0 ? ` +${more}` : '');
  return (
    <p className="journal-entry-line">
      {where ? <span>{where}</span> : null}
      {where && topics.length ? <span aria-hidden="true" className="journal-entry-dot">·</span> : null}
      {topics.length ? <span>{topics.join(', ')}</span> : null}
    </p>
  );
}

/**
 * Decorative — the title beside it names the link — so it carries no alt.
 * `sizes` is the box at either width, which keeps the optimiser on its two
 * smallest renditions; a cover from outside our bucket is drawn as it is.
 */
function Thumb({ src }: { src: string }) {
  if (!isOptimisableUrl(src, MEDIA_HOST)) {
    // eslint-disable-next-line @next/next/no-img-element -- not ours to optimise
    return <img src={src} alt="" loading="lazy" decoding="async" />;
  }
  return <Image src={src} alt="" fill sizes="(max-width: 56rem) 76px, 112px" />;
}
