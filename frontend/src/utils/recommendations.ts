import type { Recommendation, RecommendationPage, RecommendationReference, RecommendationSettings } from '../types';

export function mergeRecommendations(pages:RecommendationPage[]) {
  const recommendations = new Map<number,Recommendation>();
  const references = new Map<number,RecommendationReference>();
  const batches=new Map<number,number>();
  const origins=new Map<number,number[]>();
  for (const [batch,page] of pages.entries()) {
    for (const ref of page.references) references.set(ref.id,ref);
    for (const item of page.items) {
      const previous = recommendations.get(item.id);
      if (!previous) { recommendations.set(item.id,item); batches.set(item.id,batch); origins.set(item.id,item.referenceIds); }
      else {
        // Mantém a posição do primeiro resultado. Outra referência pode trazer o mesmo título.
        const referenceIds = [...new Set([...previous.referenceIds,...item.referenceIds])];
        recommendations.set(item.id,{...previous,referenceIds});
      }
    }
  }
  for (const id of references.keys()) recommendations.delete(id);
  return {items:[...recommendations.values()],references,batches,origins};
}

export function hiddenIds(raw:string|null):number[] {
  if (!raw) return [];
  try {
    const ids=JSON.parse(raw);
    if (Array.isArray(ids)) return [...new Set<number>(ids.filter(id=>Number.isSafeInteger(id)&&id>0))].slice(-200);
  } catch { /* Ignora preferências antigas ou inválidas. */ }
  return [];
}

export const defaults:RecommendationSettings={genres:{},feedback:[]};

type Option={ item:Recommendation; group:number; score:number; reduced:number[] };

// A animação pode vir depois de "Família" ou "Aventura". Alternar só o primeiro
// gênero deixaria esses filmes seguidos mesmo quando há opções bem diferentes.
const category=(ids:number[])=>ids.includes(16)?16:(ids[0]||0);

export function diversify(items:Recommendation[],settings:RecommendationSettings,
                          batches:Map<number,number>,filter=0,origins?:Map<number,number[]>) {
  const ignored=new Set<number>();
  const bias=new Map<number,number>();
  for (const reaction of settings.feedback) {
    const positive=reaction.choice==='more';
    if (!positive) ignored.add(reaction.id);
    const weight=(positive?1:-1)/Math.max(1,reaction.genreIds.length);
    for (const id of reaction.genreIds) bias.set(id,(bias.get(id)||0)+weight);
  }

  // Reordena separadamente as rodadas para não mover cartões já lidos ao rolar.
  const pages=new Map<number,Option[]>();
  for (const item of items) {
    const ids=item.genreIds;
    if (ignored.has(item.id)||ids.some(id=>settings.genres[id]==='never')) continue;
    const batch=batches.get(item.id)??0;
    const list=pages.get(batch)??[];
    const reduced=ids.filter(id=>settings.genres[id]==='less'&&id!==filter);
    const boosted=ids.some(id=>settings.genres[id]==='more');
    const feedback=ids.reduce((sum,id)=>sum+(bias.get(id)||0),0);
    const affinity=Math.tanh(feedback)*0.8;
    const preference=reduced.length?-0.85:boosted?1.15:0;
    list.push({item, group:category(ids), score:preference+affinity-0.055*list.length, reduced});
    pages.set(batch,list);
  }
  const selected:Recommendation[]=[];
  const recent:number[]=[];
  const lastReduced=new Map<number,number>();
  const sources=(item:Recommendation)=>origins?.get(item.id)??item.referenceIds??[];
  const uses=new Map<number,number>();
  const count=(id:number)=>uses.get(id)??0;
  let previousSource=0;
  for (const list of pages.values()) {
    uses.clear();
    const sourceCount=new Set(list.flatMap(o=>sources(o.item))).size;
    const limit=!filter && sourceCount>=4?Math.ceil(24/sourceCount):Infinity;
    const mixed=new Set(list.map(item=>item.group)).size>1;
    while (list.length) {
      let best=-1;
      let highest=-Infinity;
      let source=0;
      for (const [i,option] of list.entries()) {
        if (option.reduced.some(id=>selected.length-(lastReduced.get(id)??-10)<10)) continue;
        const {group}=option;
        const consecutive=group!==0&&recent[0]===group;
        const repeats=group?recent.filter(id=>id===group).length:0;
        const saturation=group&&settings.genres[group]!=='more'?Math.max(0,repeats-1)*1.8:0;
        // Quando há várias origens reais, prioriza a menos usada.
        const ref=sources(option.item).reduce((a,b)=>a && count(a)<=count(b)?a:b,0);
        const used=ref?count(ref):0;
        if (used>=limit) continue;
        const penalty=ref ? used*1.5+(ref===previousSource?4:0) : 0;
        const score=option.score-(consecutive?12:0)-repeats*0.65-saturation-penalty;
        if (score>highest) { best=i; highest=score; source=ref||0; }
      }
      if (best<0) break;
      const group=list[best].group;
      // Sem alternativas no fim de uma rodada muito concentrada, passe à próxima.
      if (!filter && mixed && group && recent[0]===group && settings.genres[group]!=='more') break;
      const [pick]=list.splice(best,1);
      for (const id of pick.reduced) lastReduced.set(id,selected.length);
      if (source) uses.set(source,count(source)+1);
      previousSource=source;
      selected.push(source && source!==pick.item.referenceIds[0]
        ? {...pick.item,referenceIds:[source,...pick.item.referenceIds.filter(id=>id!==source)]}
        : pick.item);
      recent.unshift(pick.group);
      if (recent.length>6) recent.pop();
    }
  }
  return selected;
}
