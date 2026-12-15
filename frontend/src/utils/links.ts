export function notificationLink(value: unknown, origin: string) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.username || url.password || !['https:', 'http:'].includes(url.protocol)) return null;
    return url.href;
  } catch { return null; }
}

export function officialSite(value: unknown) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
