'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { ADD_MEDIA_HREF, NAV_GROUPS, OVERVIEW, isActive, type NavItem } from './nav';
import { useSignOut } from './useSignOut';
import { useQueueActivity } from '../add/AddQueue';

const CONTENT = NAV_GROUPS[0].items;
/** Everything that is not Overview or Content goes behind More, so the bar stays at five thumb-sized tabs. */
const MORE = NAV_GROUPS.slice(1).flatMap((group) => group.items);

/**
 * The phone's version of the sidebar: the same destinations, at the bottom where
 * a thumb reaches, plus a floating Add button. Hidden from md up.
 */
export function AdminTabBar({ attention, unpublished }: { attention: number; unpublished: number }) {
  const pathname = usePathname();
  // The sheet remembers the page it was opened on, so navigating anywhere closes
  // it without an effect to reset it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const moreOpen = openOn === pathname;
  const setMoreOpen = (open: boolean) => setOpenOn(open ? pathname : null);
  const { busy, signOut } = useSignOut();
  const moreActive = MORE.some((item) => isActive(item.href, pathname));
  const activity = useQueueActivity();
  // Same sum as the sidebar's Add media button: waiting in this browser plus drafts a publish left behind.
  const pending = activity.waiting + unpublished;

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpenOn(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  return (
    <div className="md:hidden">
      {pathname === ADD_MEDIA_HREF ? null : (
        <Link
          href={ADD_MEDIA_HREF}
          aria-label={
            activity.running
              ? `Add media — ${activity.sending ? 'uploading' : 'preparing'} ${activity.running}, ${activity.percent}%`
              : pending
                ? `Add media — ${pending} waiting to be published`
                : 'Add media'
          }
          className="fixed right-4 bottom-[calc(var(--admin-tabbar-h)+1rem)] z-30 flex size-14 items-center justify-center rounded-full bg-gold text-ink shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
        >
          {activity.running ? (
            <span className="font-mono text-xs font-semibold">{activity.percent}%</span>
          ) : (
            <Icon name="plus" size={24} />
          )}
          {!activity.running && pending ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-frame bg-bone px-1 font-mono text-[10px] font-semibold text-ink"
            >
              {pending}
            </span>
          ) : null}
        </Link>
      )}

      {moreOpen ? (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-30 bg-black/50"
            onClick={() => setMoreOpen(false)}
          />
          <div
            id="admin-more"
            className="fixed inset-x-0 bottom-[calc(var(--admin-tabbar-h)+0.5rem)] z-30 mx-2 flex flex-col rounded-2xl border border-hairline bg-film p-2"
          >
            {MORE.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(item.href, pathname) ? 'page' : undefined}
                className="flex h-12 items-center gap-3 rounded-lg px-3 aria-[current=page]:text-gold"
              >
                <Icon name={item.icon} size={20} />
                {item.label}
              </Link>
            ))}
            <div className="my-1 border-t border-hairline" />
            <Link href="/" target="_blank" className="flex h-12 items-center px-3 text-ash">
              View site ↗
            </Link>
            <button
              type="button"
              onClick={signOut}
              disabled={busy}
              className="flex h-12 items-center px-3 text-left text-ash disabled:opacity-50"
            >
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </>
      ) : null}

      <nav
        aria-label="Admin"
        className="fixed inset-x-0 bottom-0 z-30 grid h-(--admin-tabbar-h) grid-cols-5 border-t border-hairline bg-film/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur"
      >
        {[OVERVIEW, ...CONTENT].map((item) => (
          <Tab
            key={item.href}
            item={item}
            active={isActive(item.href, pathname)}
            attention={item.href === OVERVIEW.href ? attention : 0}
          />
        ))}
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-controls="admin-more"
          onClick={() => setMoreOpen(!moreOpen)}
          className={`flex h-12 flex-col items-center justify-center gap-0.5 text-[10px] ${
            moreActive || moreOpen ? 'text-gold' : 'text-ash'
          }`}
        >
          <Icon name="more" size={22} />
          More
        </button>
      </nav>
    </div>
  );
}

function Tab({ item, active, attention }: { item: NavItem; active: boolean; attention: number }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      aria-label={attention ? `${item.label === 'Overview' ? 'Home' : item.label}, ${attention} ${attention === 1 ? 'needs' : 'need'} attention` : undefined}
      className={`flex h-12 flex-col items-center justify-center gap-0.5 text-[10px] ${active ? 'text-gold' : 'text-ash'}`}
    >
      <span className="relative">
        <Icon name={item.icon} size={22} />
        {attention ? (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 font-mono text-[9px] font-semibold text-ink"
          >
            {attention}
          </span>
        ) : null}
      </span>
      {item.label === 'Overview' ? 'Home' : item.label}
    </Link>
  );
}
