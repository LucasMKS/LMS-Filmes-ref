import type { Recommendation, RecommendationPage, RecommendationReference } from '../types';

export function mergeRecommendations(pages:RecommendationPage[]) {
  const recommendations = new Map<number,Recommendation>();
  const references = new Map<number,RecommendationReference>();
  for (const page of pages) {
    for (const ref of page.references) references.set(ref.id,ref);
    for (const item of page.items) {
      const previous = recommendations.get(item.id);
      if (!previous) recommendations.set(item.id,item);
      else {
        // Mantém a posição do primeiro resultado. Outra referência pode trazer o mesmo título.
        const referenceIds = [...new Set([...previous.referenceIds,...item.referenceIds])];
        recommendations.set(item.id,{...previous,referenceIds});
      }
    }
  }
  for (const id of references.keys()) recommendations.delete(id);
  return {items:[...recommendations.values()],references};
}

export function hiddenIds(raw:string|null):number[] {
  if (!raw) return [];
  try {
    const ids=JSON.parse(raw);
    if (Array.isArray(ids)) return [...new Set<number>(ids.filter(id=>Number.isSafeInteger(id)&&id>0))].slice(-200);
  } catch { /* Ignora preferências antigas ou inválidas. */ }
  return [];
}
