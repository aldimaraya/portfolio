import { cookies } from 'next/headers';
import { parseTimeZone, TIME_ZONE_COOKIE } from './time-zone';

/** The timezone the admin's browser last reported, or UTC before it has. Server-only. */
export async function requestTimeZone(): Promise<string> {
  return parseTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
}
