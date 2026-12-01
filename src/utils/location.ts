/**
 * Location helpers for the distance filter (work item 517).
 * Pure functions (no browser or network), so they are easy to test.
 */

export const RADIUS_MIN = 5;
export const RADIUS_MAX = 50;
export const RADIUS_STEP = 5;
export const RADIUS_DEFAULT = 25;

/**
 * Keep a distance between 5 and 50 km, rounded to steps of 5.
 * Old saved values (like 100 km) become 50 km.
 */
export function clampRadius(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return RADIUS_DEFAULT;
  const rounded = Math.round(n / RADIUS_STEP) * RADIUS_STEP;
  return Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, rounded));
}

/**
 * PDOK (the Dutch government location API) returns coordinates as text: "POINT(5.1214 52.0907)".
 * Note the order: longitude first, then latitude.
 */
export function parsePdokPoint(point: string | undefined): { lat: number; lon: number } | null {
  const match = point?.match(/POINT\(([-\d.]+)\s+([-\d.]+)\)/);
  if (!match) return null;
  const lon = Number(match[1]);
  const lat = Number(match[2]);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}
