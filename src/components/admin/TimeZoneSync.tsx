'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { TIME_ZONE_COOKIE } from '@/lib/admin/time-zone';

/**
 * Tells the server which timezone this browser is in, for pages that count by
 * day: the days are grouped in the database, so relabelling them here would not
 * be enough. `zone` is what the page was rendered in. When it differs (a first
 * visit, or the admin has travelled) the cookie is set and the page re-rendered.
 * A blocked cookie leaves the page in UTC rather than looping, because the
 * refresh then hands back the same `zone` and the effect does not run again.
 */
export function TimeZoneSync({ zone }: { zone: string }) {
  const router = useRouter();
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!here || here === zone) return;
    document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(here)}; path=/admin; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [zone, router]);
  return null;
}
