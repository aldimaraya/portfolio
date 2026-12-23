'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { PHONE_BELOW } from '@/lib/photo/phone-grid';
import { followedPageLink } from './page-link';

/**
 * How long a tap is held for the old page to fade: page-leave's 140ms in
 * globals.css and about a frame more, since the animation starts on the frame
 * after the tap and following sooner would cut its end off.
 */
const LEAVE_MS = 160;
/** Past this, a page that faded for a link that never landed comes back. */
const RESTORE_MS = 6_000;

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
 * On a phone, fades the page out before the link that was tapped is followed.
 *
 * The router swaps pages in one step and offers nowhere to put an exit, so the
 * tap is held for the length of the fade and then made again. Repeating the
 * click, rather than calling the router, leaves next/link's own behaviour — its
 * prefetch, its options, any onClick — exactly as it was.
 *
 * React's <ViewTransition> is the obvious tool for this and was tried first. On
 * iOS Safari the picture of the old page stayed at full strength on top of the
 * new one and then vanished, so nothing here depends on snapshots.
 */
function useLeaveBeforeFollowing(pathname: string) {
  const page = useRef<HTMLDivElement>(null);
  const left = useRef(false);

  useEffect(() => {
    const phone = window.matchMedia(`(max-width: ${PHONE_BELOW - 0.02}px)`);
    let following = false;
    let follow: ReturnType<typeof setTimeout> | undefined;
    let restore: ReturnType<typeof setTimeout> | undefined;

    const comeBack = () => {
      clearTimeout(follow);
      clearTimeout(restore);
      left.current = false;
      page.current?.removeAttribute('data-leaving');
    };

    const onClick = (event: MouseEvent) => {
      if (following || !phone.matches) return;
      const anchor = followedPageLink(event);
      if (!anchor) return;

      // Stopped here so next/link never sees this one. NavigationProgress
      // listens on the same node, so its bar still starts at the tap.
      event.preventDefault();
      event.stopPropagation();
      page.current?.setAttribute('data-leaving', 'true');

      // A second tap on another link during the fade wins.
      clearTimeout(follow);
      clearTimeout(restore);
      follow = setTimeout(() => {
        left.current = true;
        following = true;
        anchor.click();
        following = false;
      }, LEAVE_MS);
      restore = setTimeout(comeBack, RESTORE_MS);
    };

    // A page left by a full load can be shown again exactly as it was: faded.
    window.addEventListener('pageshow', comeBack);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('pageshow', comeBack);
      document.removeEventListener('click', onClick, true);
      clearTimeout(follow);
      clearTimeout(restore);
    };
  }, []);

  // Only a page that followed an exit gets the slower entrance. First loads stay
  // quick, and so does going back: iOS has already animated that swipe.
  useLayoutEffect(() => {
    if (left.current) page.current?.setAttribute('data-arriving', 'true');
    left.current = false;
  }, [pathname]);

  return page;
}

/**
 * Eases each public page into place on navigation and, on a phone, the previous
 * one out first.
 *
 * The pathname is used as a React key rather than read for its value: changing a
 * key remounts the subtree, and a remounted element runs its CSS animation
 * again. Without it the wrapper persists across navigations and the animation
 * fires once, on first load, and never after. It also means the two attributes
 * above never outlive the page they were set on.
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
  const page = useLeaveBeforeFollowing(pathname);

  return (
    <div key={pathname} ref={page} className="page-enter">
      {children}
    </div>
  );
}
