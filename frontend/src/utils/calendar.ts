/** Datas do catálogo são dias civis, inclusive quando o dispositivo está a oeste de UTC. */
export function calendarDate(value?: string | null) {
  const match = /^(\d{4})-(\d\d)-(\d\d)(?:$|T)/.exec(value ?? '');
  if (!match) return '';
  const [, year, month, day] = match;
  const parsed = new Date(Date.UTC(+year, +month - 1, +day));
  if (parsed.getUTCFullYear() !== +year || parsed.getUTCMonth() !== +month - 1 || parsed.getUTCDate() !== +day) return '';
  return day + '/' + month + '/' + year;
}

export function calendarYear(value?: string | null) {
  return calendarDate(value).slice(-4);
}
