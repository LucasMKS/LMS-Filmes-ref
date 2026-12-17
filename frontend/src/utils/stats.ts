export type Scope = 'todos'|'filmes'|'series';

export function statsYear(raw:string|null) {
  if (!raw || !/^\d{4}$/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= 1900 && value <= new Date().getFullYear() ? value : undefined;
}

export function ratingsLink(scope:Scope,year?:number,bucket?:number) {
  const params = new URLSearchParams({tipo:scope});
  if (year) params.set('anoAvaliacao', String(year));
  if (bucket !== undefined) params.set('nota',bucket===4 ? 'abaixo-5' : String(bucket));
  return '/avaliados?'+params.toString();
}

export function ratingBand(value:string|null) {
  if (value==='abaixo-5') return 'range-under-5';
  if (value==='10') return 'exact-10';
  if (value && /^min-[6-9]$/.test(value)) return value;
  return value && /^[5-9]$/.test(value) ? 'range-'+value : 'all';
}

export function scoreLabel(bucket:number) {
  if (bucket===4) return 'abaixo de 5';
  if (bucket===10) return '10';
  return 'de '+bucket+' a '+bucket+',9';
}

export function matchesScore(rating:number, filter:string) {
  if (filter==='all') return true;
  if (!Number.isFinite(rating)) return false;
  if (filter==='exact-10') return rating===10;
  if (filter==='range-under-5') return rating<5;
  if (filter.startsWith('min-')) return rating>=Number(filter.slice(4));
  return Math.floor(rating)===Number(filter.slice(6));
}
