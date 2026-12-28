import type { TmdbCreditItem, TmdbPerson } from '../types';
import { genres } from './genres';
import { getReleaseTimestamp, isMediaReleased } from './mediaFilters';

export const categories=Object.keys(genres).map(Number).filter(id=>id!==10763 && id!==10767)
  .sort((a,b)=>genres[a].localeCompare(genres[b],'pt-BR'));
export const selections={
  recommended:'Recomendados',crossover:'Atuaram juntos',popular:'Populares',
  top_rated:'Mais bem avaliados',gems:'Joias escondidas',recent:'Recentes'
};
export const orders={
  default:'Da seleção','rating-desc':'Maior nota','rating-asc':'Menor nota',
  'release-desc':'Mais recentes','release-asc':'Mais antigos','title-asc':'Título A–Z'
};
export const releases={all:'Todas as estreias',released:'Já lançados',upcoming:'Em breve'};
export const actorOrders={recent:'Adicionados recentemente','name-asc':'Nome A–Z','credits-desc':'Mais produções'};
export const mediaTypes={all:'Filmes e séries',movie:'Filmes',tv:'Séries'};
export type Patch=Record<string,string|number|boolean|undefined>;

// O TMDB pode devolver um crédito por papel, inclusive participações sem crédito em tela.
export function uniqueCredits(cast:TmdbCreditItem[]) {
  const titles=new Map<string,TmdbCreditItem>();
  for(const item of cast){
    const type=item.media_type||(item.first_air_date||item.name?'tv':'movie');
    const key=type+'_'+item.id;
    if(!titles.has(key)) titles.set(key,{...item,media_type:type});
  }
  return [...titles.values()];
}
export const resetTitles={tipo:'',aba:'',ordem:'',estreia:'',nota:0,ocultar:false,titulo:'',generos:'',excluir:''};

export function readActorFilters(params:URLSearchParams) {
  function option<T extends Record<string,string>>(key:string,options:T,fallback:keyof T) {
    const value=params.get(key);
    return value && Object.prototype.hasOwnProperty.call(options,value)?value as keyof T:fallback;
  }
  const ids=(key:string)=>Array.from(new Set((params.get(key)||'').split(',').map(Number)
    .filter(n=>categories.includes(n))));
  const exclude=ids('excluir');
  const minRating=Number(params.get('nota'));
  return {
    explore:params.get('vista')==='explorar'||!!params.get('q')?.trim(),
    actors:params.get('modo')==='atores',
    actorSortBy:option('ordemAtores',actorOrders,'recent'),
    simpleActorSearch:params.get('ator')?.slice(0,100)||'',
    activeTab:option('aba',selections,'recommended'),
    mediaTypeFilter:option('tipo',mediaTypes,'all'),
    releaseFilter:option('estreia',releases,'all'),
    mediaSortBy:option('ordem',orders,'default'),
    hideRated:params.get('ocultar')==='1',
    minRating:[6,7,8,9].includes(minRating)?minRating:0,
    titleFilter:params.get('titulo')?.slice(0,100)||'',
    include:ids('generos').filter(id=>!exclude.includes(id)),exclude,
  };
}
export type ActorFilters=ReturnType<typeof readActorFilters>;
// O BrowserRouter já gravou a URL mesmo que a tela ainda mostre os filtros anteriores.
export function changeFilters(patch:Patch) {
  const next=new URLSearchParams(window.location.search);
  for(const [key,value] of Object.entries(patch)) {
    if(!value)next.delete(key);
    else next.set(key,value===true?'1':String(value));
  }
  return next;
}
export function matchesCategories(ids:number[]|undefined,{include,exclude}:Pick<ActorFilters,'include'|'exclude'>){
  return (!include.length || ids?.some(id=>include.includes(id))) && !ids?.some(id=>exclude.includes(id));
}
export const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

export interface AggregatedMediaItem extends TmdbCreditItem {
  matchedActors: Array<{ id: number; name: string; character: string }>;
  recommendationScore?: number;
  popularity?: number;
}

const talkKeywords = [
    'talk show',
    'tonight show',
    'late show',
    'late night with',
    'jimmy kimmel',
    'jimmy fallon',
    'stephen colbert',
    'graham norton',
    'james corden',
    'seth meyers',
    'conan o’brien',
    "conan o'brien",
    'the daily show',
    'ellen degeneres',
    'the ellen show',
    'kelly clarkson show',
    'live with kelly',
    'good morning america',
    'today show',
    'the view',
    'watch what happens live',
    'the talk',
    'chelsea lately',
    'last call with',
    'real time with bill maher',
    'last week tonight',
    'saturday night live',
  ];

// Filtro robusto para identificar e remover Talk Shows e programas de entrevistas
export const isTalkShow = (item: TmdbCreditItem & {genres?:{id:number;name:string}[]}): boolean => {
  // TMDB genre ID 10767 = 'Talk' / 'Talk Show', 10763 = 'News'
  if (item.genre_ids && Array.isArray(item.genre_ids)) {
    if (item.genre_ids.includes(10767) || item.genre_ids.includes(10763)) {
      return true;
    }
  }
  if (item.genres && Array.isArray(item.genres)) {
    if (item.genres.some((g) => g.id === 10767 || g.id === 10763 || /talk/i.test(g.name))) {
      return true;
    }
  }

  const title = (item.title || item.name || '').toLowerCase();
  const character = (item.character || '').toLowerCase();

  if (title==='conan' || talkKeywords.some((kw) => title.includes(kw))) {
    return true;
  }

  // Se for programa de TV e o ator interpreta a si mesmo (Self, Himself, Herself, Guest)
  const isTv = item.media_type === 'tv' || Boolean(item.first_air_date);
  if (isTv) {
    if (
      character === 'self' ||
      character === 'himself' ||
      character === 'herself' ||
      character.startsWith('self -') ||
      character.startsWith('guest -') ||
      character === 'guest' ||
      character === 'convidado'
    ) {
      return true;
    }
  }

  return false;
};


export function aggregate(selectedActors:TmdbPerson[],actorCreditsMap:Record<number,TmdbCreditItem[]>) {
    if (selectedActors.length === 0) return [];

    const mediaMap = new Map<string, AggregatedMediaItem>();

    selectedActors.forEach((actor) => {
      const items = actorCreditsMap[actor.id] || [];
      items.forEach((item) => {
        // Exclui Talk Shows completamente
        if (isTalkShow(item)) return;

        const mediaType = item.media_type || (item.first_air_date ? 'tv' : 'movie');
        const key = `${mediaType}_${item.id}`;
        const existing = mediaMap.get(key);
        const character = item.character || '';

        if (existing) {
          if (!existing.matchedActors.some((a) => a.id === actor.id)) {
            existing.matchedActors.push({ id: actor.id, name: actor.name, character });
          }
        } else {
          mediaMap.set(key, {
            ...item,
            media_type: mediaType,
            matchedActors: [{ id: actor.id, name: actor.name, character }],
          });
        }
      });
    });

    const all = Array.from(mediaMap.values());

    // Algoritmo Ponderado LMS Recomenda
    all.forEach((item) => {
      const voteAvg = item.vote_average || 0;
      const voteCnt = item.vote_count || 0;
      const pop = item.popularity || 0;
      const matchedCount = item.matchedActors.length;

      const ratingScore = voteAvg * 10;
      const popScore = Math.min(100, Math.log10(Math.max(1, pop)) * 25);
      const confidence = Math.min(1, Math.log10(Math.max(1, voteCnt + 1)) / 3.8);
      const crossoverBonus = matchedCount > 1 ? (matchedCount - 1) * 45 : 0;

      item.recommendationScore = (ratingScore * 0.55 + popScore * 0.45) * (0.4 + confidence * 0.6) + crossoverBonus;
    });

    return all;
}

export function matchingTitles(aggregatedMedia:AggregatedMediaItem[],filters:ActorFilters,
  movieRatings:Record<number,unknown>,serieRatings:Record<number,unknown>) {
    const {mediaTypeFilter,minRating,releaseFilter,hideRated,titleFilter,activeTab}=filters;
    let result = aggregatedMedia;

    if (mediaTypeFilter !== 'all') {
      result = result.filter((m) => m.media_type === mediaTypeFilter);
    }

    if (minRating > 0) {
      result = result.filter((m) => (m.vote_average || 0) >= minRating);
    }

    if (releaseFilter !== 'all') {
      result = result.filter((m) => {
        const relDate = m.release_date || m.first_air_date;
        const released = isMediaReleased(relDate);
        return releaseFilter === 'released' ? released : !released;
      });
    }

    if (hideRated) {
      result = result.filter((m) => {
        const isRated = m.media_type === 'tv' ? serieRatings[m.id]!=null : movieRatings[m.id]!=null;
        return !isRated;
      });
    }

    if (filters.include.length || filters.exclude.length) {
      result=result.filter(item=>matchesCategories(item.genre_ids,filters));
    }
    const q=normalize(titleFilter);
    if (q) {
      result=result.filter(item=>normalize(item.title||item.name||'').includes(q) ||
        item.matchedActors.some(a=>normalize(a.name).includes(q)||normalize(a.character).includes(q)));
    }

    if (activeTab === 'crossover') {
      result = result.filter((m) => m.matchedActors.length >= 2);
    } else if (activeTab === 'gems') {
      result = result.filter((m) => (m.vote_average || 0) >= 6.8 && (m.vote_count || 0) >= 15 && (m.vote_count || 0) <= 3000);
    }

    return result;
}

export function filterTitles(aggregatedMedia:AggregatedMediaItem[],filters:ActorFilters,
  movieRatings:Record<number,unknown>,serieRatings:Record<number,unknown>) {
    const {activeTab,mediaSortBy}=filters;
    const copy = [...matchingTitles(aggregatedMedia,filters,movieRatings,serieRatings)];

    if (mediaSortBy !== 'default') {
      copy.sort((a, b) => {
        const aTitle = a.title || a.name || '';
        const bTitle = b.title || b.name || '';
        const aDate = getReleaseTimestamp(a.release_date || a.first_air_date);
        const bDate = getReleaseTimestamp(b.release_date || b.first_air_date);
        if (mediaSortBy === 'rating-desc') return (b.vote_average || 0) - (a.vote_average || 0);
        if (mediaSortBy === 'rating-asc') return (a.vote_average || 0) - (b.vote_average || 0);
        if (mediaSortBy === 'release-desc') return bDate - aDate;
        if (mediaSortBy === 'release-asc') {
          if (!aDate && !bDate) return 0;
          if (!aDate) return 1;
          if (!bDate) return -1;
          return aDate - bDate;
        }
        if (mediaSortBy === 'title-asc') return aTitle.localeCompare(bTitle, 'pt-BR');
        return 0;
      });
      return copy;
    }

    switch (activeTab) {
      case 'recommended':
      case 'crossover':
        copy.sort((a, b) => (b.recommendationScore || 0) - (a.recommendationScore || 0));
        break;
      case 'popular':
        copy.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
        break;
      case 'top_rated':
      case 'gems':
        copy.sort((a, b) => {
          const diff = (b.vote_average || 0) - (a.vote_average || 0);
          if (diff !== 0) return diff;
          return (b.vote_count || 0) - (a.vote_count || 0);
        });
        break;
      case 'recent':
        copy.sort((a, b) => {
          const dateA = a.release_date || a.first_air_date || '';
          const dateB = b.release_date || b.first_air_date || '';
          return dateB.localeCompare(dateA);
        });
        break;
    }

    return copy;
}
