import { ArrowRight, CircleAlert, RefreshCw, SearchX, Library } from 'lucide-react';
import { Link } from 'react-router-dom';

export type LoadIssue='failed'|'partial'|undefined;

export function LoadingGrid({label}:{label:string}){
  return <div className="lb-wait" role="status">
    <span>{label}…</span>
    <div className="lm-posters" aria-hidden="true">
      {Array.from({length:6},(_,i)=><div key={i} className="lm-loading"/>)}
    </div>
  </div>;
}

export function LoadNotice({retry,partial=false}:{retry:()=>void;partial?:boolean}){
  return <div className="lb-notice" role="alert">
    <CircleAlert size={20} aria-hidden/>
    <span>{partial?'Alguns dados não carregaram. Os resultados podem estar incompletos.':
      'Não foi possível carregar esta página. Seus filtros foram mantidos.'}</span>
    <button onClick={retry}><RefreshCw size={15}/>Tentar novamente</button>
  </div>;
}

type EmptyProps={title:string; help:string; clear?:()=>void; hidden?:boolean; browse?:boolean};
export function EmptyLibrary({title,help,clear,hidden,browse=true}:EmptyProps){
  const Icon=clear?SearchX:Library;
  return <section className="lb-empty" role="status">
    <Icon size={30} aria-hidden/>
    <h2>{clear?'Nenhum resultado para estes filtros':hidden?'Títulos ocultos no perfil':title}</h2>
    <p>{clear?'Mude a busca ou remova os filtros para ver mais títulos.':hidden?
      'As categorias ocultas no seu perfil incluem todos os títulos desta seleção.':help}</p>
    {clear?<button onClick={clear}>Limpar filtros</button>:hidden?
      <Link to="/perfil">Rever categorias <ArrowRight size={16}/></Link>:browse&&
      <Link to="/filmes">Explorar catálogo <ArrowRight size={16}/></Link>}
  </section>;
}
