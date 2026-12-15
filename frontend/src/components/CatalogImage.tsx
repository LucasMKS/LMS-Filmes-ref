import {useState, type ComponentProps} from 'react';
import {Film, UserRound} from 'lucide-react';

type Props = ComponentProps<'img'> & { person?:boolean };

/** Capas e retratos ausentes usam um ícone local, inclusive se o CDN falhar. */
export function CatalogImage({person,src,alt,className,...props}:Props) {
  const [failed,setFailed] = useState<string>();
  if (!src || src===failed) {
    const Icon = person ? UserRound : Film;
    return <span className={'lm-missing '+(className||'')} role={alt?'img':undefined} aria-label={alt||undefined}>
      <Icon aria-hidden/>
    </span>;
  }
  return <img loading="lazy" decoding="async" {...props} src={src} alt={alt??''} className={className}
    onError={()=>setFailed(src)}/>;
}
