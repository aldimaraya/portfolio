'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, ViewTransition } from 'react';

/**
 * Opens every followed link at the top of its page. Next leaves the scroll alone
 * whenever the new page's content already starts on screen, and here it sits
 * below the header: a link followed from slightly down a page, or into a page too
 * short to scroll far, opened with the header cut off.
 *
 * Back and forward keep the position the browser restores, and a #fragment the
 * one it names. The traversal is remembered as the path it led to rather than as
 * a flag, because going back through the wall's filters fires popstate without
 * changing page, and a flag would still be up at the next link.
 */
function useOpenAtTop(pathname: string) {
  const shown = useRef(pathname);
  const traversedTo = useRef<string | null>(null);

  useEffect(() => {
    const onPopState = () => {
      traversedTo.current = window.location.pathname;
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // A layout effect, so the page is in place before it is first painted. Next's
  // own scrolling happens deeper in the tree, so it has already run.
  useLayoutEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const traversed = traversedTo.current === pathname;
    traversedTo.current = null;
    if (traversed || window.location.hash) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
}

/**
 * Eases each public page out and the next one in on navigation.
 *
 * The pathname is used as a React key rather than read for its value: changing a
 * key remounts the subtree, which is what makes the old page an exit and the new
 * one an entrance. Without it the wrapper persists across navigations and
 * nothing plays after the first load.
 *
 * The entrance is `.page-enter`, an ordinary CSS animation. The exit needs
 * `<ViewTransition>`: the browser keeps a picture of the outgoing page, so there
 * is something to fade out. globals.css shows that exit at phone widths only.
 * Back and forward get the entrance alone — React skips view transitions there,
 * which suits a phone's back swipe, since it animates itself.
 *
 * The plain div between them is the element the browser captures, kept separate
 * so that it carries no opacity or transform of its own while being captured.
 *
 * `default="none"` keeps it to navigations: without it any transition or
 * Suspense reveal inside a page would cross-fade the whole page.
 *
 * `children` arrives as a prop, so marking this file a client component does not
 * pull the pages themselves across the boundary — they stay server-rendered.
 *
 * Known cost: the remount discards the browser's scroll position on a back
 * navigation. Accepted deliberately — the alternative is animating without a
 * remount, which means tracking navigation direction and only animating forward,
 * for a gain that is invisible on three short pages.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useOpenAtTop(pathname);

  return (
    <ViewTransition key={pathname} enter="page-swap" exit="page-swap" default="none">
      <div>
        <div className="page-enter">{children}</div>
      </div>
    </ViewTransition>
  );
}
