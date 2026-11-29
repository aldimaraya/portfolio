'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { withQuery } from '@/lib/admin/query';

/** Long enough that ←/→ through a dozen items costs one request, not a dozen. */
const SYNC_MS = 300;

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

  useEffect(() => {
    const wanted = JSON.parse(key) as Record<string, string | null>;
    function sync() {
      pending.current = null;
      clearTimeout(timer);
      const { pathname, search, hash } = window.location;
      const href = withQuery({ pathname, search, hash }, wanted);
      if (href !== `${pathname}${search}${hash}`) router.replace(href, { scroll: false });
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
