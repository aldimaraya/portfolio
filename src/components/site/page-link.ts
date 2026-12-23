/**
 * The link a click is about to follow to another page of this site, or null for
 * every other click: a new tab, a download, another site, or a link that only
 * changes the query or fragment of the page already open.
 *
 * Shared by NavigationProgress and PageTransition, which both act on a click
 * before the router does and have to agree on which ones count.
 */
export function followedPageLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return null;
  }
  const anchor = (event.target as Element | null)?.closest?.('a');
  if (!anchor || !anchor.href || anchor.hasAttribute('download')) return null;
  if (anchor.target && anchor.target !== '_self') return null;

  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname) return null;
  return anchor;
}
