import { useGenreIndex } from '../hooks/useGenreIndex';
import { CatalogImage } from '../components/CatalogImage';
import { Modal } from '../components/Modal';
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { customListApi, actorListApi } from '../services/api';
import { CustomList, ActorList, CustomListItem, ActorListItem } from '../types';
import {
  FolderHeart,
  Plus,
  Pencil,
  Trash2,
  Film,
  Users,
  Search,
  Sparkles,
  X,
  ExternalLink,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';

export const ListsPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'media' | 'actors'>('media');
  const [mediaLists, setMediaLists] = useState<CustomList[]>([]);
  const {visible:showCover}=useGenreIndex(mediaLists.flatMap(list=>
    (list.items||[]).slice(0,4).map(item=>({type:item.mediaType||item.type||'serie',id:item.mediaId||item.id}))
  ));
  const [actorLists, setActorLists] = useState<ActorList[]>([]);
  const [partial, setPartial] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Modais de Criação e Edição
  const [dialogError, setDialogError] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createType, setCreateType] = useState<'media' | 'actors'>('media');
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal de Renomear
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [editingList, setEditingList] = useState<{ id: number; type: 'media' | 'actors'; name: string; description: string } | null>(null);

  // Modal de Exclusão
  const [deletingList, setDeletingList] = useState<{ id: number; type: 'media' | 'actors'; name: string } | null>(null);


  useEffect(() => {
    loadLists();
  }, []);

  const loadLists = async () => {
    setLoading(true);
    setPartial(false);
    try {
      const [mRes, aRes] = await Promise.all([
        customListApi.getUserLists().catch(() => { setPartial(true); return { data: [] }; }),
        actorListApi.getUserLists().catch(() => { setPartial(true); return { data: [] }; }),
      ]);
      setMediaLists(mRes.data || []);
      setActorLists(aRes.data || []);
    } catch {
      toast.error('Erro ao carregar listas');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateModal = (type: 'media' | 'actors' = activeTab) => {
    setCreateType(type);
    setNameInput('');
    setDescInput('');
    setIsCreateModalOpen(true);
  };

  useEffect(() => { setDialogError(''); }, [isCreateModalOpen, isRenameModalOpen, deletingList]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) {
      setDialogError('Por favor, informe o nome da lista.');
      return;
    }

    setDialogError('');
    setSubmitting(true);
    try {
      if (createType === 'media') {
        const res = await customListApi.createList({
          name: nameInput.trim(),
          description: descInput.trim() || undefined,
        });
        setMediaLists([res.data, ...mediaLists]);
        toast.success(`Lista "${res.data.name}" criada com sucesso!`);
      } else {
        const res = await actorListApi.createList({
          name: nameInput.trim(),
          description: descInput.trim() || undefined,
        });
        setActorLists([res.data, ...actorLists]);
        toast.success(`Lista de atores "${res.data.name}" criada com sucesso!`);
      }
      setActiveTab(createType);
      setSearchQuery("");
      setIsCreateModalOpen(false);
      setNameInput('');
      setDescInput('');
    } catch {
      setDialogError('Erro ao criar lista.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRenameModal = (list: CustomList | ActorList, type: 'media' | 'actors', e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingList({
      id: list.id,
      type,
      name: list.name,
      description: list.description || '',
    });
    setNameInput(list.name);
    setDescInput(list.description || '');
    setIsRenameModalOpen(true);
  };

  const handleUpdateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingList || !nameInput.trim()) return;

    setDialogError('');
    setSubmitting(true);
    try {
      if (editingList.type === 'media') {
        const res = await customListApi.updateList(editingList.id, {
          name: nameInput.trim(),
          description: descInput.trim(),
        });
        setMediaLists((prev) => prev.map((l) => (l.id === editingList.id ? res.data : l)));
        toast.success('Lista atualizada com sucesso!');
      } else {
        const res = await actorListApi.updateList(editingList.id, {
          name: nameInput.trim(),
          description: descInput.trim(),
        });
        setActorLists((prev) => prev.map((l) => (l.id === editingList.id ? res.data : l)));
        toast.success('Lista de atores atualizada com sucesso!');
      }
      setIsRenameModalOpen(false);
      setEditingList(null);
    } catch {
      setDialogError('Erro ao atualizar lista.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenDeleteModal = (list: CustomList | ActorList, type: 'media' | 'actors', e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletingList({
      id: list.id,
      type,
      name: list.name,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deletingList) return;

    setDialogError('');
    setSubmitting(true);
    try {
      if (deletingList.type === 'media') {
        await customListApi.deleteList(deletingList.id);
        setMediaLists((prev) => prev.filter((l) => l.id !== deletingList.id));
        toast.success(`Lista "${deletingList.name}" removida.`);
      } else {
        await actorListApi.deleteList(deletingList.id);
        setActorLists((prev) => prev.filter((l) => l.id !== deletingList.id));
        toast.success(`Lista de atores "${deletingList.name}" removida.`);
      }
      setDeletingList(null);
    } catch {
      setDialogError('Erro ao excluir lista.');
    } finally {
      setSubmitting(false);
    }
  };

  // Helper para URL de poster/backdrop
  const getMediaImageUrl = (item: CustomListItem, preferBackdrop = false) => {
    const path = preferBackdrop ? item.backdropPath || item.posterPath : item.posterPath || item.backdropPath;
    if (!path) return '';
    return path.startsWith('http') ? path : `https://image.tmdb.org/t/p/w500${path}`;
  };

  const getActorImageUrl = (item: ActorListItem) => {
    if (!item.profilePath) return '';
    return item.profilePath.startsWith('http') ? item.profilePath : `https://image.tmdb.org/t/p/w185${item.profilePath}`;
  };

  // Renderizador de capas dinâmicas (idêntico ao LMS-Filmes antigo)
  const renderMediaCover = (list: CustomList) => {
    const items = (list.items||[]).slice(0,4).filter(item=>showCover(item.mediaType||item.type||'serie',item.mediaId||item.id));
    const count = items.length;

    if (count === 0) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-purple-950/20 to-black/40 text-white/20">
          <FolderHeart className="w-8 h-8 mb-1 text-purple-400/40" />
          <span className="text-[11px] font-semibold text-white/40">{list.items?.length?'Sem prévia':'Lista vazia'}</span>
        </div>
      );
    }

    if (count === 1) {
      return (
        <CatalogImage
          src={getMediaImageUrl(items[0], true)}
          alt={items[0].title || 'Capa'}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
      );
    }

    if (count === 2) {
      return (
        <div className="grid grid-cols-2 gap-0.5 w-full h-full">
          {items.slice(0, 2).map((item, idx) => (
            <div key={idx} className="relative w-full h-full bg-white/5 overflow-hidden">
              <CatalogImage
                src={getMediaImageUrl(item)}
                alt={item.title || 'Capa'}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
          ))}
        </div>
      );
    }

    if (count === 3) {
      return (
        <div className="grid grid-cols-3 gap-0.5 w-full h-full">
          {items.slice(0, 3).map((item, idx) => (
            <div key={idx} className="relative w-full h-full bg-white/5 overflow-hidden">
              <CatalogImage
                src={getMediaImageUrl(item)}
                alt={item.title || 'Capa'}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-0.5 w-full h-full">
        {items.slice(0, 4).map((item, idx) => (
          <div key={idx} className="relative w-full h-full bg-white/5 overflow-hidden">
            <CatalogImage
              src={getMediaImageUrl(item, true)}
              alt={item.title || 'Capa'}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          </div>
        ))}
      </div>
    );
  };

  const renderActorCover = (list: ActorList) => {
    const items = list.items || [];
    const count = items.length;

    if (count === 0) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-amber-950/20 to-black/40 text-white/20">
          <Users className="w-8 h-8 mb-1 text-amber-400/40" />
          <span className="text-[11px] font-semibold text-white/40">Lista Vazia</span>
        </div>
      );
    }

    if (count === 1) {
      return (
        <CatalogImage person
          src={getActorImageUrl(items[0])}
          alt={items[0].name || 'Ator'}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
      );
    }

    if (count === 2) {
      return (
        <div className="grid grid-cols-2 gap-0.5 w-full h-full">
          {items.slice(0, 2).map((item, idx) => (
            <div key={idx} className="relative w-full h-full bg-white/5 overflow-hidden">
              <CatalogImage person
                src={getActorImageUrl(item)}
                alt={item.name || 'Ator'}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
          ))}
        </div>
      );
    }

    if (count === 3) {
      return (
        <div className="grid grid-cols-3 gap-0.5 w-full h-full">
          {items.slice(0, 3).map((item, idx) => (
            <div key={idx} className="relative w-full h-full bg-white/5 overflow-hidden">
              <CatalogImage person
                src={getActorImageUrl(item)}
                alt={item.name || 'Ator'}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 gap-0.5 w-full h-full">
        {items.slice(0, 4).map((item, idx) => (
          <div key={idx} className="relative w-full h-full bg-white/5 overflow-hidden">
            <CatalogImage person
              src={getActorImageUrl(item)}
              alt={item.name || 'Ator'}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            />
          </div>
        ))}
      </div>
    );
  };

  // Listas filtradas por busca
  const filteredMediaLists = useMemo(() => {
    if (!searchQuery.trim()) return mediaLists;
    const q = searchQuery.toLowerCase();
    return mediaLists.filter((l) => l.name.toLowerCase().includes(q) || (l.description && l.description.toLowerCase().includes(q)));
  }, [mediaLists, searchQuery]);

  const filteredActorLists = useMemo(() => {
    if (!searchQuery.trim()) return actorLists;
    const q = searchQuery.toLowerCase();
    return actorLists.filter((l) => l.name.toLowerCase().includes(q) || (l.description && l.description.toLowerCase().includes(q)));
  }, [actorLists, searchQuery]);

  return (
    <div className="lm-collections">
      <div className="lm-wrap">
        {/* Cabeçalho da Página */}
        <div className="lm-collection-title">
          <div>
            <div className="flex items-center gap-3">
              <div className="lm-collection-icon">
                <FolderHeart className="w-6 h-6 text-purple-400" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Minhas listas
                </h1>
                <p className="text-sm text-white/50 font-medium mt-0.5">
                  Organize seus filmes, séries e artistas favoritos.
                </p>
              </div>
            </div>
          </div>

          <button
            onClick={() => handleOpenCreateModal(activeTab)}
            className="lm-action font-bold rounded-2xl h-11 px-5 shadow-lg shadow-purple-900/20 flex items-center gap-2 self-start sm:self-auto transition-all hover:scale-[1.02] cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Nova Lista
          </button>
        </div>

        {/* Barra de Filtros & Abas */}
        {partial && <div className="lm-history-error" role="alert">
          Algumas listas não carregaram. <button onClick={loadLists}>Tentar novamente</button>
        </div>}
        <div className="lm-collection-filter">
          {/* Tabs */}
          <div className="lm-switch">
            <button aria-pressed={activeTab==='media'}
              onClick={() => setActiveTab('media')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all cursor-pointer ${
                activeTab === 'media'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-900/30'
                  : 'text-white/40 hover:text-white/80'
              }`}
            >
              <Film className="w-4 h-4" />
              Filmes & Séries ({mediaLists.length})
            </button>
            <button aria-pressed={activeTab==='actors'}
              onClick={() => setActiveTab('actors')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all cursor-pointer ${
                activeTab === 'actors'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-900/30'
                  : 'text-white/40 hover:text-white/80'
              }`}
            >
              <Users className="w-4 h-4" />
              Atores ({actorLists.length})
            </button>
          </div>

          {/* Busca de Lista */}
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-white/30 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input aria-label="Buscar por nome da lista"
              type="text"
              placeholder="Buscar por nome da lista..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-[#14141c] border border-white/10 text-white placeholder:text-white/30 text-xs rounded-2xl focus:border-purple-500 focus:outline-none"
            />
            {searchQuery && (
              <button aria-label="Limpar busca"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-xs"
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        {/* Listagem de Cards */}
        <div className="mt-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-[#14141c] border border-white/[0.06] rounded-3xl p-5 space-y-4 animate-pulse"
                >
                  <div className="aspect-[16/9] w-full bg-white/5 rounded-2xl" />
                  <div className="space-y-2">
                    <div className="h-5 bg-white/10 rounded-lg w-3/4" />
                    <div className="h-3.5 bg-white/5 rounded-lg w-1/2" />
                  </div>
                  <div className="pt-4 border-t border-white/5 flex justify-between items-center">
                    <div className="h-3 bg-white/5 rounded w-1/3" />
                    <div className="h-3 bg-white/5 rounded w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : activeTab === 'media' ? (
            filteredMediaLists.length === 0 ? (
              <div className="text-center py-20 bg-[#14141c]/40 rounded-3xl border border-dashed border-white/10 space-y-4 max-w-xl mx-auto">
                <div className="w-16 h-16 rounded-full bg-purple-500/10 border border-purple-500/20 flex items-center justify-center mx-auto">
                  <FolderHeart className="w-8 h-8 text-purple-400" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-xl font-bold text-white">
                    {searchQuery ? 'Nenhuma lista encontrada' : 'Nenhuma lista criada ainda'}
                  </h3>
                  <p className="text-xs text-white/50 leading-relaxed px-6">
                    {searchQuery
                      ? `Não encontramos nenhuma lista com o nome "${searchQuery}".`
                      : 'Você pode criar listas personalizadas como "Para Assistir", "Melhores Filmes de Terror" ou "Maratona de Fim de Semana".'}
                  </p>
                </div>
                {!searchQuery && (
                  <button
                    onClick={() => handleOpenCreateModal('media')}
                    className="lm-action font-bold rounded-2xl px-6 h-11 shadow-lg shadow-purple-900/20 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Criar minha primeira lista
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredMediaLists.map((list) => {
                  const itemsCount = list.items?.length || 0;

                  return (
                    <div
                      key={list.id}
                      onClick={() => navigate(`/listas/${list.id}`)}
                      className="group relative bg-[#14141c] border border-white/[0.08] hover:border-purple-500/40 rounded-3xl p-5 transition-all duration-300 cursor-pointer hover:-translate-y-1 hover:shadow-2xl hover:shadow-purple-950/20 overflow-hidden flex flex-col justify-between"
                    >
                      {/* Efeito Glow Topo */}
                      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                      <div className="space-y-4">
                        {/* Colagem de capas dinâmica */}
                        <div className="relative aspect-[16/9] w-full bg-black/40 rounded-2xl overflow-hidden border border-white/5">
                          {renderMediaCover(list)}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#14141c] via-transparent to-transparent opacity-40 pointer-events-none" />
                        </div>

                        {/* Informações da lista */}
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors line-clamp-1">
                              {list.name}
                            </h3>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {(() => {
                                const validRatings = list.items?.map((i) => i.voteAverage).filter((v): v is number => typeof v === 'number' && v > 0) || [];
                                if (validRatings.length === 0) return null;
                                const avg = (validRatings.reduce((a, b) => a + b, 0) / validRatings.length).toFixed(1);
                                return (
                                  <span className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 font-bold border border-amber-500/20" title={`Média TMDB: ${avg}`}>
                                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                    {avg}
                                  </span>
                                );
                              })()}
                              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/5 text-white/60 font-semibold border border-white/10">
                                {itemsCount} {itemsCount === 1 ? 'item' : 'itens'}
                              </span>
                            </div>
                          </div>
                          {list.description && (
                            <p className="text-xs text-white/50 line-clamp-2 mt-1.5 font-medium">
                              {list.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Rodapé do Card com Ações */}
                      <div className="pt-4 mt-4 border-t border-white/5 flex items-center justify-between text-xs text-white/40">
                        <span className="font-medium">
                          Atualizada em{' '}
                          {list.updatedAt
                            ? new Date(list.updatedAt).toLocaleDateString('pt-BR')
                            : new Date(list.createdAt).toLocaleDateString('pt-BR')}
                        </span>

                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => handleOpenRenameModal(list, 'media', e)}
                            title="Renomear Lista"
                            className="p-1.5 hover:bg-white/10 rounded-lg text-white/70 hover:text-white transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => handleOpenDeleteModal(list, 'media', e)}
                            title="Excluir Lista"
                            className="p-1.5 hover:bg-red-500/20 rounded-lg text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            filteredActorLists.length === 0 ? (
              <div className="text-center py-20 bg-[#14141c]/40 rounded-3xl border border-dashed border-white/10 space-y-4 max-w-xl mx-auto">
                <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto">
                  <Users className="w-8 h-8 text-amber-400" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-xl font-bold text-white">
                    {searchQuery ? 'Nenhuma lista de atores encontrada' : 'Nenhuma lista de atores criada'}
                  </h3>
                  <p className="text-xs text-white/50 leading-relaxed px-6">
                    {searchQuery
                      ? `Não encontramos nenhuma lista de atores com o nome "${searchQuery}".`
                      : 'Organize atores favoritos para descobrir crossovers e recomendações exclusivas das produções em que atuaram juntos.'}
                  </p>
                </div>
                {!searchQuery && (
                  <button
                    onClick={() => handleOpenCreateModal('actors')}
                    className="lm-action font-bold rounded-2xl px-6 h-11 shadow-lg shadow-purple-900/20 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Criar lista de atores
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredActorLists.map((list) => {
                  const itemsCount = list.items?.length || 0;

                  return (
                    <div
                      key={list.id}
                      onClick={() => navigate(`/listas/atores/${list.id}`)}
                      className="group relative bg-[#14141c] border border-white/[0.08] hover:border-purple-500/40 rounded-3xl p-5 transition-all duration-300 cursor-pointer hover:-translate-y-1 hover:shadow-2xl hover:shadow-purple-950/20 overflow-hidden flex flex-col justify-between"
                    >
                      {/* Efeito Glow Topo */}
                      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-purple-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

                      <div className="space-y-4">
                        {/* Colagem de capas dinâmica */}
                        <div className="relative aspect-[16/9] w-full bg-black/40 rounded-2xl overflow-hidden border border-white/5">
                          {renderActorCover(list)}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#14141c] via-transparent to-transparent opacity-40 pointer-events-none" />
                        </div>

                        {/* Informações da lista */}
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-lg font-bold text-white group-hover:text-purple-300 transition-colors line-clamp-1">
                              {list.name}
                            </h3>
                            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/5 text-white/60 font-semibold border border-white/10 flex-shrink-0">
                              {itemsCount} {itemsCount === 1 ? 'ator' : 'atores'}
                            </span>
                          </div>
                          {list.description && (
                            <p className="text-xs text-white/50 line-clamp-2 mt-1.5 font-medium">
                              {list.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Rodapé do Card com Ações */}
                      <div className="pt-4 mt-4 border-t border-white/5 flex items-center justify-between text-xs text-white/40">
                        <span className="font-medium">
                          Atualizada em{' '}
                          {list.updatedAt
                            ? new Date(list.updatedAt).toLocaleDateString('pt-BR')
                            : new Date(list.createdAt).toLocaleDateString('pt-BR')}
                        </span>

                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => handleOpenRenameModal(list, 'actors', e)}
                            title="Renomear Lista"
                            className="p-1.5 hover:bg-white/10 rounded-lg text-white/70 hover:text-white transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => handleOpenDeleteModal(list, 'actors', e)}
                            title="Excluir Lista"
                            className="p-1.5 hover:bg-red-500/20 rounded-lg text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>

      {/* Modal: Criar Nova Lista */}
      {isCreateModalOpen && (
        <Modal title="Criar lista" className="lm-list-form" close={()=>{if (!submitting) setIsCreateModalOpen(false);}}>
          <div className="bg-[#12121a] border border-white/10 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 w-full max-w-md shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            {dialogError && <p className="lm-modal-error" role="alert">{dialogError}</p>}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <FolderHeart className="w-5 h-5 text-purple-400" />
                <h3 className="text-lg font-bold text-white">Criar Nova Lista</h3>
              </div>
              <button
                aria-label="Fechar"
                disabled={submitting} onClick={() => setIsCreateModalOpen(false)}
                className="text-white/40 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateList} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-white/70">Tipo de Lista</label>
                <div className="grid grid-cols-2 gap-2 bg-black/40 p-1 rounded-xl border border-white/5">
                  <button
                    type="button"
                    onClick={() => setCreateType('media')}
                    className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      createType === 'media'
                        ? 'bg-purple-600 text-white shadow'
                        : 'text-white/40 hover:text-white'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" /> Filmes & Séries
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateType('actors')}
                    className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                      createType === 'actors'
                        ? 'bg-purple-600 text-white shadow'
                        : 'text-white/40 hover:text-white'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" /> Atores
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="criar-nome" className="text-xs font-semibold text-white/70">Nome da Lista *</label>
                <input id="criar-nome"
                  type="text"
                  placeholder="Ex: Favoritos de Suspense, Maratona 2026..."
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  autoFocus
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/30 focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="criar-descricao" className="text-xs font-semibold text-white/70">Descrição (opcional)</label>
                <textarea id="criar-descricao"
                  placeholder="Breve descrição sobre o conteúdo ou objetivo desta lista..."
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  rows={3}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/30 focus:border-purple-500 focus:outline-none resize-none"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting} onClick={() => setIsCreateModalOpen(false)}
                  className="flex-1 py-2.5 rounded-2xl border border-white/10 text-white/70 hover:text-white hover:bg-white/5 text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || !nameInput.trim()}
                  className="flex-1 py-2.5 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-900/30 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Criando...' : 'Criar Lista'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Modal: Renomear / Editar Lista */}
      {isRenameModalOpen && (
        <Modal title="Editar lista" className="lm-list-form" close={()=>{if (!submitting) setIsRenameModalOpen(false);}}>
          <div className="bg-[#12121a] border border-white/10 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 w-full max-w-md shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            {dialogError && <p className="lm-modal-error" role="alert">{dialogError}</p>}
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Pencil className="w-5 h-5 text-purple-400" />
                <h3 className="text-lg font-bold text-white">Editar Lista</h3>
              </div>
              <button
                aria-label="Fechar"
                disabled={submitting} onClick={() => setIsRenameModalOpen(false)}
                className="text-white/40 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateList} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="editar-nome" className="text-xs font-semibold text-white/70">Nome da Lista *</label>
                <input id="editar-nome"
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  autoFocus
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/30 focus:border-purple-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="editar-descricao" className="text-xs font-semibold text-white/70">Descrição</label>
                <textarea id="editar-descricao"
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  rows={3}
                  className="w-full bg-black/40 border border-white/10 rounded-2xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/30 focus:border-purple-500 focus:outline-none resize-none"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submitting} onClick={() => setIsRenameModalOpen(false)}
                  className="flex-1 py-2.5 rounded-2xl border border-white/10 text-white/70 hover:text-white hover:bg-white/5 text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || !nameInput.trim()}
                  className="flex-1 py-2.5 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-lg shadow-purple-900/30 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}

      {/* Modal: Confirmar Exclusão */}
      {deletingList && (
        <Modal title="Excluir lista" className="lm-list-form" close={()=>{if (!submitting) setDeletingList(null);}}>
          <div className="bg-[#12121a] border border-white/10 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 w-full max-w-sm shadow-2xl space-y-4 text-center max-h-[90dvh] overflow-y-auto">
            {dialogError && <p className="lm-modal-error" role="alert">{dialogError}</p>}
            <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center mx-auto text-red-400">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Excluir Lista</h3>
              <p className="text-xs text-white/60 mt-1">
                Tem certeza de que deseja excluir <strong className="text-white">"{deletingList.name}"</strong>? Esta ação não pode ser desfeita.
              </p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={submitting} onClick={() => setDeletingList(null)}
                className="flex-1 py-2.5 rounded-2xl border border-white/10 text-white/70 hover:text-white hover:bg-white/5 text-xs font-semibold transition-all cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={submitting}
                className="flex-1 py-2.5 rounded-2xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold shadow-lg shadow-red-900/30 transition-all disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
