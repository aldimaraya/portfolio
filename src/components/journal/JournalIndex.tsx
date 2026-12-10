'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import {
  journalContents,
  journalHref,
  matchesFilter,
  monthLabel,
  parseJournalFilter,
  sameFilter,
  type JournalEntry,
  type JournalFilter,
} from '@/lib/post/contents';
import { PostList } from './PostList';

/**
 * /journal: the contents column beside the sheet of entries.
 *
 * The filter is read here, on the client, for the reason the photo wall's is:
 * a page that reads `searchParams` is dynamic, and this one should come off the
 * CDN. Every entry is in the static HTML already, so a shelf is a filter over
 * an array this is holding. The page's Suspense fallback is the unfiltered
 * view, so the prerendered HTML is the whole journal rather than a blank.
 */
export function JournalIndex({ entries }: { entries: JournalEntry[] }) {
  const params = useSearchParams();
  const filter = useMemo(() => parseJournalFilter(new URLSearchParams(params.toString())), [params]);
  return <JournalIndexView entries={entries} filter={filter} />;
}

export function JournalIndexView({ entries, filter }: { entries: JournalEntry[]; filter: JournalFilter | null }) {
  const contents = useMemo(() => journalContents(entries), [entries]);
  const shown = useMemo(() => entries.filter((entry) => matchesFilter(entry, filter)), [entries, filter]);

  return (
    <div className="journal-index">
      <ContentsColumn contents={contents} filter={filter} />
      <div className="journal-sheet">
        <FiledUnder contents={contents} filter={filter} />
        {shown.length ? (
          <PostList posts={shown} />
        ) : (
          <p className="journal-empty">
            Nothing filed under {filterName(filter, contents)} yet. <Link href="/journal" scroll={false}>All entries</Link>
          </p>
        )}
      </div>
    </div>
  );
}

function filterName(filter: JournalFilter | null, contents: Contents): string {
  if (!filter) return 'that';
  if (filter.kind === 'topic') return contents.topics.find((topic) => topic.slug === filter.value)?.label ?? filter.value;
  if (filter.kind === 'month') return monthLabel(filter.value);
  return filter.value;
}

type Contents = ReturnType<typeof journalContents>;

/**
 * The wide-screen column: a smaller sheet of the same paper, set like the
 * contents page of a notebook — roman-numbered parts, dotted leaders to a
 * count. Hidden below the width that can hold it beside the entries, where
 * FiledUnder takes over.
 */
function ContentsColumn({ contents, filter }: { contents: Contents; filter: JournalFilter | null }) {
  return (
    <nav className="journal-contents" aria-labelledby="journal-contents-title">
      <p id="journal-contents-title" className="journal-contents-title">
        Contents
      </p>

      <h2 className="journal-contents-heading">
        <span aria-hidden="true">I · </span>Topics
      </h2>
      <ul className="journal-contents-list">
        <ContentsLine target={null} filter={filter} label="All entries" count={contents.total} />
        {contents.topics.map((topic) => (
          <ContentsLine
            key={topic.slug}
            target={{ kind: 'topic', value: topic.slug }}
            filter={filter}
            label={topic.label}
            count={topic.count}
          />
        ))}
      </ul>

      {contents.places.length ? (
        <>
          <h2 className="journal-contents-heading">
            <span aria-hidden="true">II · </span>Places
          </h2>
          <ul className="journal-contents-list">
            {contents.places.map((place) => (
              <ContentsLine
                key={place.name}
                target={{ kind: 'place', value: place.name }}
                filter={filter}
                label={place.name}
                count={place.count}
                place
              />
            ))}
          </ul>
        </>
      ) : null}

      <h2 className="journal-contents-heading">
        <span aria-hidden="true">{contents.places.length ? 'III' : 'II'} · </span>Archive
      </h2>
      <ul className="journal-contents-list">
        {contents.months.map((month) => (
          <ContentsLine
            key={month.key}
            target={{ kind: 'month', value: month.key }}
            filter={filter}
            label={month.label}
            count={month.count}
          />
        ))}
      </ul>
    </nav>
  );
}

function ContentsLine({
  target,
  filter,
  label,
  count,
  place = false,
}: {
  target: JournalFilter | null;
  filter: JournalFilter | null;
  label: string;
  count: number;
  /** Places are set in italic, as names in running text are. */
  place?: boolean;
}) {
  const current = sameFilter(target, filter);
  return (
    <li>
      <Link
        href={journalHref(target)}
        scroll={false}
        aria-current={current ? 'page' : undefined}
        className="journal-contents-link"
        data-place={place || undefined}
      >
        <span className="journal-contents-label">{label}</span>
        <span aria-hidden="true" className="journal-contents-leader" />
        <span className="journal-contents-count">
          <span className="sr-only">, </span>
          {count}
          <span className="sr-only">{count === 1 ? ' entry' : ' entries'}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * The narrow-screen contents: one scrolling line across the top of the sheet,
 * topics, then places, then the archive's months. The months come last because
 * that list only grows, but they have to be here: the column that holds them is
 * hidden at these widths, so without them a phone could reach no month at all.
 */
function FiledUnder({ contents, filter }: { contents: Contents; filter: JournalFilter | null }) {
  return (
    <nav className="journal-filed" aria-label="Filed under">
      <p className="journal-filed-title" aria-hidden="true">
        Filed under
      </p>
      <ul className="journal-filed-list">
        <FiledLink target={null} filter={filter} label="All" count={contents.total} />
        {contents.topics.map((topic) => (
          <FiledLink
            key={topic.slug}
            target={{ kind: 'topic', value: topic.slug }}
            filter={filter}
            label={topic.label}
            count={topic.count}
          />
        ))}
        {contents.places.map((place) => (
          <FiledLink
            key={place.name}
            target={{ kind: 'place', value: place.name }}
            filter={filter}
            label={place.name}
            count={place.count}
            place
          />
        ))}
        {contents.months.map((month) => (
          <FiledLink
            key={month.key}
            target={{ kind: 'month', value: month.key }}
            filter={filter}
            label={month.label}
            count={month.count}
          />
        ))}
      </ul>
    </nav>
  );
}

function FiledLink({
  target,
  filter,
  label,
  count,
  place = false,
}: {
  target: JournalFilter | null;
  filter: JournalFilter | null;
  label: string;
  count: number;
  place?: boolean;
}) {
  const current = sameFilter(target, filter);
  return (
    <li>
      <Link
        href={journalHref(target)}
        scroll={false}
        aria-current={current ? 'page' : undefined}
        className="journal-filed-link"
        data-place={place || undefined}
      >
        <span className="journal-filed-label">
          {label}
          <span className="journal-filed-count">
            <span className="sr-only">, </span>
            {count}
            <span className="sr-only">{count === 1 ? ' entry' : ' entries'}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}
