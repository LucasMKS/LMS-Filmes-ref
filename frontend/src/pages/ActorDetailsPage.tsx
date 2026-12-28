import { usePageLimit } from '../hooks/usePagePosition';
import { useProfile } from '../hooks/useProfile';
import { ArrowLeft, Calendar, MapPin, ListPlus, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { LoadMore } from '../components/LoadMore';
import { CatalogImage } from '../components/CatalogImage';
import { calendarDate } from '../utils/calendar';
import React, { useState, useEffect } from 'react';
import { CategoryTags, SelectedCategories } from '../components/ActorFilters';
import { changeFilters, matchesCategories, readActorFilters, uniqueCredits, type Patch } from '../utils/actorLibrary';
import './actors.css';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { actorApi } from '../services/api';
import { TmdbPersonDetail, TmdbPersonCredits } from '../types';
import { MediaCard } from '../components/MediaCard';
import { AddActorToListModal } from '../components/AddActorToListModal';
import { useAuthStore } from '../store/useAuthStore';
import { useUserRatingsStore } from '../store/useUserRatingsStore';
import { toast } from 'sonner';

export const ActorDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [expanded,setExpanded]=useState(false);
  const navigate = useNavigate();
  const {allows}=useProfile();
  const actorId = Number(id);
  const { isAuthenticated } = useAuthStore();
  const { movieRatings, serieRatings } = useUserRatingsStore();

  const [actor, setActor] = useState<TmdbPersonDetail | null>(null);
  const [credits, setCredits] = useState<TmdbPersonCredits | null>(null);
  const [loading, setLoading] = useState(true);
  const [isListModalOpen, setIsListModalOpen] = useState(false);
  const [params,setParams]=useSearchParams();
  const filters=readActorFilters(params);
  const creditType=filters.mediaTypeFilter;
  const [visibleCount, setVisibleCount] = usePageLimit(24);

  const update=(patch:Patch)=>{
    setParams(changeFilters(patch),{replace:true});
  };

  useEffect(() => {
    if (actorId) {
      loadActor();
    }
  }, [actorId]);

  const loadActor = async () => {
    setLoading(true);
    try {
      const [detailRes, creditsRes] = await Promise.all([
        actorApi.getDetails(actorId),
        actorApi.getCredits(actorId),
      ]);
      setActor(detailRes.data);
      setCredits({...creditsRes.data,cast:uniqueCredits(creditsRes.data.cast??[])});
    } catch (err) {
      toast.error('Erro ao carregar detalhes do ator');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!actor) {
    return (
      <div className="min-h-screen max-w-7xl mx-auto px-4 py-20 text-center">
        <h2 className="text-2xl font-bold text-white">Ator não encontrado</h2>
        <Link to="/listas/atores" className="text-indigo-400 hover:underline mt-4 inline-block">
          Voltar para a lista de atores
        </Link>
      </div>
    );
  }

  const hideRated=isAuthenticated&&filters.hideRated;
  const byType=(credits?.cast||[]).filter(item=>creditType==='all'||item.media_type===creditType);
  const allowed=byType.filter(allows);
  const isRated=(item:TmdbPersonCredits['cast'][number])=>
    (item.media_type==='tv'?serieRatings:movieRatings)[item.id]!=null;
  const ratedCount=allowed.filter(item=>isRated(item)&&matchesCategories(item.genre_ids,filters)).length;
  const visibleCredits=hideRated?allowed.filter(item=>!isRated(item)):allowed;
  const filteredCredits = visibleCredits.filter(item=>matchesCategories(item.genre_ids,filters));

  return (
    <div className="lm-record">
      <div className="lm-wrap">
        <button
          type="button"
          onClick={() => {
            if (window.history.state?.idx > 0) {
              navigate(-1);
            } else {
              navigate('/listas/atores');
            }
          }}
          className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Voltar
        </button>

        {/* Profile Info */}
        <div className="lm-person">
          <div className="lm-portrait">
            <CatalogImage person
              src={
                actor.profile_path
                  ? `https://image.tmdb.org/t/p/w342${actor.profile_path}`
                  : ''
              }
              alt={actor.name}
              className="w-full h-auto object-cover"
            />
          </div>

          <div className="lm-person-body">
            <div>
              <h1 className="text-3xl sm:text-4xl font-black text-white">{actor.name}</h1>
              <p className="text-sm text-zinc-400 mt-1">{actor.known_for_department || 'Ator / Atriz'}</p>
            </div>

            <div className="lm-person-facts">
              {actor.birthday && (
                <div className="flex items-center gap-1.5 px-3 py-1 bg-zinc-900 rounded-lg border border-zinc-800">
                  <Calendar className="w-4 h-4 text-zinc-400" />
                  <span>
                    Nascimento: {calendarDate(actor.birthday)}
                    {actor.deathday && ` — Falecimento: ${calendarDate(actor.deathday)}`}
                  </span>
                </div>
              )}

              {actor.place_of_birth && (
                <div className="flex items-center gap-1.5 px-3 py-1 bg-zinc-900 rounded-lg border border-zinc-800">
                  <MapPin className="w-4 h-4 text-zinc-400" />
                  <span>{actor.place_of_birth}</span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={()=>isAuthenticated?setIsListModalOpen(true):navigate('/login',{state:{from:window.location.pathname}})}
                className="lm-primary"
              >
                <ListPlus className="w-4 h-4" />
                Adicionar às Minhas Listas
              </button>
            </div>

            {actor.biography && <div className="lm-bio">
              <h2>Biografia</h2>
              <p className={expanded?'':'lm-bio-preview'}>{actor.biography}</p>
              {(actor.biography.length>180 || actor.biography.includes('\n')) &&
                <button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Recolher':'Ler biografia completa'}</button>}
            </div>}
          </div>
        </div>

        {/* Filmography Section */}
        <div>
          <div className="lm-credit-tools" id="filmografia">
            <h2>Filmografia</h2>
            <div className="lm-switch">
              {(['all','movie','tv'] as const).map((kind,i)=>
                <button key={kind} aria-pressed={creditType===kind} onClick={()=>update({tipo:kind==='all'?'':kind})}>
                  {['Tudo','Filmes','Séries'][i]}
                </button>)}
            </div>
          </div>

          <div className="ac-tags ac-profile">
            <CategoryTags items={visibleCredits} filters={filters} change={update}/>
            {isAuthenticated&&ratedCount>0&&<button className="ac-button"
              onClick={()=>update({ocultar:!hideRated})}>
              {hideRated?<Eye size={16}/>:<EyeOff size={16}/>}
              {hideRated?'Mostrar avaliados':'Ocultar avaliados'} ({ratedCount})
            </button>}
            {allowed.length<byType.length&&<Link className="ac-link" to="/perfil">Categorias ocultas no perfil</Link>}
            <SelectedCategories filters={filters} change={update}/>
          </div>
          {!filteredCredits.length&&<p className="lm-feedback">Nenhum título encontrado para esta seleção.</p>}
          <div className="lm-posters">
            {filteredCredits.slice(0, visibleCount).map((item) => (
              <MediaCard
                key={`${item.media_type}-${item.id}`}
                id={item.id}
                title={item.title || item.name || 'Sem título'}
                posterPath={item.poster_path}
                voteAverage={item.vote_average}
                releaseDate={item.release_date || item.first_air_date}
                type={item.media_type === 'tv' ? 'serie' : 'movie'}
                userRating={item.media_type === 'tv' ? serieRatings[item.id] || null : movieRatings[item.id] || null}
              />
            ))}
          </div>

          {/* Botão Ver Mais */}
          {filteredCredits.length > visibleCount && (
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                <LoadMore load={()=>setVisibleCount(prev=>prev+24)} label="Ver mais obras"/>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredCredits.length)}
                className="w-full sm:w-auto px-5 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 text-sm font-semibold transition-all cursor-pointer"
              >
                Ver Todos ({filteredCredits.length})
              </button>
            </div>
          )}

          {/* Opção de recolher caso tenha expandido muito */}
          {visibleCount > 24 && filteredCredits.length > 24 && visibleCount >= filteredCredits.length && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => {
                  setVisibleCount(24);
                    document.getElementById('filmografia')?.scrollIntoView();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-400 hover:text-white transition-all cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                Recolher lista
              </button>
            </div>
          )}
        </div>
      </div>

      <AddActorToListModal
        isOpen={isListModalOpen}
        onClose={() => setIsListModalOpen(false)}
        actorId={actorId}
        actorName={actor.name}
        profilePath={actor.profile_path}
        department={actor.known_for_department}
      />
    </div>
  );
};
