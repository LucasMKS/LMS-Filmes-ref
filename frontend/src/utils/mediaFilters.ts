export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns true if the media has a known release/first_air date in the past or today.
 * Returns false if the date is in the future or missing/unknown (upcoming/unreleased).
 */
export function isMediaReleased(dateStr?: string | null): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  if (!trimmed) return false;
  const isoPrefix = trimmed.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoPrefix)) return false;
  return isoPrefix <= getLocalTodayIso();
}

export function getReleaseTimestamp(dateStr?: string | null): number {
  if (!dateStr || typeof dateStr !== 'string') return 0;
  const parsed = Date.parse(dateStr);
  return Number.isNaN(parsed) ? 0 : parsed;
}
