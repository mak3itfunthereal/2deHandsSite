/**
 * "Promote an ad to Top" (story 506).
 * Pure functions, so they are easy to test.
 */

export type BoostOption = { days: number; price: number };

/** What a seller can buy. Payment is a mock for now (real payment belongs in the backend). */
export const BOOST_OPTIONS: BoostOption[] = [
  { days: 3, price: 1.99 },
  { days: 7, price: 3.99 },
];

/** Date (ISO text) until which an ad stays on top, counted from now. */
export function boostUntil(days: number, now: Date = new Date()): string {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Is the ad on top right now?
 * - top without an end date (old mock data) counts as on top
 * - top with an end date only counts until that date
 */
export function isTopActive(
  ad: { top?: boolean; topUntil?: string },
  now: Date = new Date(),
): boolean {
  if (!ad.top) return false;
  if (!ad.topUntil) return true;
  return new Date(ad.topUntil).getTime() > now.getTime();
}
