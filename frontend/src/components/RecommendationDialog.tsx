import { useProfile } from '../hooks/useProfile';
import { useEffect, useRef, useState } from 'react';
import { EyeOff, RotateCcw, SlidersHorizontal, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { recommendationApi } from '../services/api';
import { genres, genreOptions } from '../utils/genres';
import type { GenreLevel, Reaction, Recommendation, RecommendationSettings, RecommendationType } from '../types';
import './recommendation-dialog.css';

interface Props {
  type:RecommendationType;
  target:Recommendation|'genres';
  settings:RecommendationSettings;
  onHide:(item:Recommendation)=>void;
  saved:(next:RecommendationSettings,refresh:boolean)=>void;
  close:()=>void;
}

export default function RecommendationDialog({type,target,settings,onHide,saved,close}:Props) {
  const {blocked}=useProfile();
  const ref=useRef<HTMLDialogElement>(null);
  const [levels,setLevels]=useState(settings.genres);
  const [tab,setTab]=useState<'genres'|'feedback'>('genres');
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const title=target==='genres'?'Personalizar':target.title;
  const category=type==='movie'?'Filmes':'Séries';
  const current=target==='genres'?null:settings.feedback.find(item=>item.id===target.id);
  const changed=genreOptions[type].some(id=>(levels[id]||'normal')!==(settings.genres[id]||'normal'));

  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);

  async function save(item?:Reaction) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const {data}=item?await recommendationApi.react(type,item):await recommendationApi.saveGenres(type,levels);
      if (!data?.genres || !Array.isArray(data.feedback)) throw new Error('Preferências indisponíveis');
      saved(data,!item);
      if (!item || target!=='genres') close();
      toast.success(!item?'Preferências salvas em '+category.toLowerCase():
        item.choice==='normal'?'Preferência removida':item.choice==='more'?'Vamos sugerir mais títulos parecidos':'Vamos sugerir menos títulos parecidos');
    } catch {
      setFailed(true);
    } finally { setBusy(false); }
  }
  const react=(choice:Reaction['choice'])=>{
    if (target==='genres') return;
    const genreIds=target.genreIds.filter(id=>genreOptions[type].includes(id));
    save({id:target.id,title:target.title.slice(0,240),choice,genreIds});
  };

  return <dialog ref={ref} className={'rp-dialog'+(target==='genres'?'':' rp-item')}
    aria-labelledby="rp-title" onCancel={e=>{e.preventDefault();if(!busy)close();}}
    onClick={e=>{if(e.target===e.currentTarget&&!busy) close();}}>
    <div>
      <header>
        <div><small><SlidersHorizontal size={14}/>{category}</small><h2 id="rp-title">{title}</h2></div>
        <button className="rp-close" aria-label="Fechar" disabled={busy} onClick={close}><X size={19}/></button>
      </header>
      {target==='genres'?<>
        <div className="rp-tabs" role="group" aria-label="Preferências">
          <button aria-pressed={tab==='genres'} onClick={()=>setTab('genres')}>Gêneros</button>
          <button aria-pressed={tab==='feedback'} onClick={()=>setTab('feedback')}>Títulos ({settings.feedback.length})</button>
        </div>
        {tab==='genres'?<>
          <p>As escolhas valem para {category.toLowerCase()} em todos os seus dispositivos. “Mostrar menos” limita a 1 em 10 na seleção geral. “Não recomendar” também exclui títulos que combinam gêneros.</p>
          {genreOptions[type].some(blocked)&&<p>As categorias ocultas no perfil também ficam fora das sugestões.</p>}
          <div className="rp-list" key="genres">
            {genreOptions[type].filter(id=>!blocked(id)).map(id=><label key={id}>
              <span>{genres[id]}</span>
              <select aria-label={genres[id]} value={levels[id]||'normal'} disabled={busy}
                onChange={e=>setLevels(prev=>({...prev,[id]:e.target.value as GenreLevel}))}>
                <option value="more">Mostrar mais</option>
                <option value="normal">Normal</option>
                <option value="less">Mostrar menos</option>
                <option value="never">Não recomendar</option>
              </select>
            </label>)}
          </div>
          <footer>
            <button disabled={busy} onClick={()=>setLevels({})}><RotateCcw size={15}/>Restaurar padrão</button>
            <button className="lm-primary" disabled={busy||!changed} onClick={()=>save()}>{busy?'Salvando…':'Salvar alterações'}</button>
          </footer>
        </>:<>
          <p>Use o menu de cada sugestão para indicar o que você quer ver com mais ou menos frequência.</p>
          <div className="rp-feedback" key="feedback">
            {!settings.feedback.length&&<p>Nenhuma preferência por título ainda.</p>}
            {settings.feedback.map(item=><div key={item.id}>
              <span><strong>{item.title}</strong><small>{item.choice==='more'?'Mostrar mais como este':'Não tenho interesse'}</small></span>
              <button aria-label={'Desfazer — '+item.title} disabled={busy}
                onClick={()=>save({...item,choice:'normal'})}>Desfazer</button>
            </div>)}
          </div>
        </>}
      </>:<div className="rp-options">
        <button disabled={busy} onClick={()=>react(current?.choice==='more'?'normal':'more')}>
          <ThumbsUp/><span><strong>{current?.choice==='more'?'Desfazer preferência':'Mostrar mais como este'}</strong>
            <small>{current?.choice==='more'?'Deixe de usar este título como referência.':'Use este título como referência.'}</small></span>
        </button>
        <button disabled={busy} onClick={()=>react('less')}>
          <ThumbsDown/><span><strong>Não tenho interesse</strong><small>Remova esta sugestão e reduza as parecidas.</small></span>
        </button>
        <button disabled={busy} onClick={()=>{onHide(target);close();}}>
          <EyeOff/><span><strong>Ocultar sugestão</strong><small>Oculte só este título neste navegador.</small></span>
        </button>
      </div>}
      {failed&&<p role="alert">Não foi possível salvar. Tente novamente.</p>}
    </div>
  </dialog>;
}
