/**
 * Calendar days in the admin's own timezone, for the Overview's and Engagement's
 * day-by-day numbers. Pure: the zone comes from the browser through a cookie
 * (components/admin/TimeZoneSync.tsx), read by lib/admin/request-time-zone.ts.
 *
 * A "day" here is a label, not an instant: a Date at midnight UTC carrying the
 * local calendar date, the shape a `date` column comes back in. zoneMidnight
 * turns one into the moment that day began.
 */

export const TIME_ZONE_COOKIE = 'admin_time_zone';
export const DEFAULT_TIME_ZONE = 'UTC';

/**
 * The zone a cookie names, or UTC. It is passed on to Postgres, so an offset
 * such as "+07:00" is refused although Intl takes it: Postgres reads the sign
 * of one the other way round.
 */
export function parseTimeZone(value: string | undefined): string {
  if (!value || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** The zone's wall clock at `at`, written as if it were UTC. */
function wallClock(at: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
}

/** The calendar day `at` falls on in `zone`. */
export function zoneDay(at: Date, zone: string): Date {
  const day = new Date(wallClock(at, zone));
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

/** The instant `day` begins in `zone`. */
export function zoneMidnight(day: Date, zone: string): Date {
  const offset = (at: number) => wallClock(new Date(at), zone) - at;
  // Twice, because the first offset is read at midnight UTC, which can be on
  // the other side of a clock change from midnight in the zone.
  const guess = day.getTime() - offset(day.getTime());
  const at = new Date(day.getTime() - offset(guess));
  // Where clocks go forward at midnight itself (Santiago, Havana) that midnight
  // never happens and the second pass lands an hour into the day before; the
  // first guess is then the moment the day really began.
  return zoneDay(at, zone) < day ? new Date(guess) : at;
}
