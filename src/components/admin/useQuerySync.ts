'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { withQuery } from '@/lib/admin/query';

/**
 * Long enough that ←/→ through a run of items, or a word typed into search,
 * costs one request rather than one per step.
 */
const SYNC_MS = 800;

type Router = ReturnType<typeof useRouter>;

/**
 * The URL this page last asked the router for. Ahead of `window.location` while
 * that replace is in flight (a force-dynamic page takes a moment to render), so
 * every URL is built from here instead: built from `window.location`, a second
 * change made inside that window would start from the stale query, and could be
 * mistaken for no change at all and dropped. Module scope, so the hook and
 * RollHeading's hash removal build on each other rather than overwriting each
 * other. Cleared whenever a library mounts or unmounts, so a later visit never
 * starts from an old one.
 */
let requested: string | null = null;

function here(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}`;
}

/**
 * Moves the URL through the router, from wherever it is heading: see
 * `requested`. The hash alone is read live, because the "+ New roll" link sets
 * it natively and no replace ever records that.
 */
export function replaceUrl(router: Router, next: (current: URL) => string) {
  const current = new URL(requested ?? here(), window.location.origin);
  current.hash = window.location.hash;
  const from = `${current.pathname}${current.search}${current.hash}`;
  const href = next(current);
  if (href === from) return;
  requested = href;
  router.replace(href, { scroll: false });
}

/**
 * Keeps a library page's view state (selection, filter, search) in its query
 * string, through the router rather than `window.history.replaceState`.
 *
 * Writing history directly is what scrolled the page to the top mid-edit. Next
 * adopts a hand-written URL but keeps the page tree it last rendered, and that
 * tree's page segment is keyed by the old query. The next server action that
 * revalidates anything re-renders the page for the new URL, the keys disagree,
 * Next takes the page for a newly navigated one, and it scrolls to it. Once per
 * URL change, which is why it looked random. A `router.replace` moves the URL and
 * the tree together; `scroll: false` keeps the replace itself still.
 *
 * Each sync is a request for the page segment, so it waits for state to settle.
 * A pending sync goes out at once on any pointer press or Enter, so it is in the
 * router's queue before whatever that press starts. A link to another page
 * would otherwise be overtaken by a replace that fired just after it.
 */
export function useQuerySync(entries: Record<string, string | null>) {
  const router = useRouter();
  const pending = useRef<(() => void) | null>(null);
  const key = JSON.stringify(entries);

  // Declared first, so it runs before the sync effect below on mount.
  useEffect(() => {
    requested = null;
    return () => {
      requested = null;
    };
  }, []);

  useEffect(() => {
    const wanted = JSON.parse(key) as Record<string, string | null>;
    function sync() {
      pending.current = null;
      clearTimeout(timer);
      replaceUrl(router, (current) => withQuery(current, wanted));
    }
    const timer = setTimeout(sync, SYNC_MS);
    pending.current = sync;
    return () => {
      clearTimeout(timer);
      pending.current = null;
    };
  }, [key, router]);

  useEffect(() => {
    const flush = () => pending.current?.();
    const onKey = (event: KeyboardEvent) => event.key === 'Enter' && flush();
    document.addEventListener('pointerdown', flush, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', flush, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, []);
}
