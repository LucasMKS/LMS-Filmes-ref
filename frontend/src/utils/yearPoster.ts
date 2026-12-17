import type { Retrospective } from '../types';

export async function savePoster(data:Retrospective) {
  const canvas=document.createElement('canvas');
  canvas.width=1080;
  canvas.height=1350;
  const ctx=canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponível');
  // Usa só a arte local. Não carrega fotos, pôsteres do TMDB ou informações da conta.
  const art=new Image();
  art.src='/retrospectiva.svg';
  await art.decode();
  ctx.fillStyle='#100f1c';
  ctx.fillRect(0,0,1080,1350);
  ctx.drawImage(art,0,0,1080,864);
  const draw=(s:string,x:number,y:number,size:number,color:string,max=955)=>{
    ctx.fillStyle=color;
    ctx.textAlign='center';
    ctx.font='bold '+size+'px "Segoe UI", Arial, sans-serif';
    ctx.fillText(s,x,y,max);
  };
  const gold='#ffca79', ivory='#fff2d7';
  draw('LMS FILMES    /    RETROSPECTIVA',540,108,34,gold);
  draw(String(data.year),540,350,280,ivory);
  const h=Math.floor(data.estimatedMinutes/60);
  const m=data.estimatedMinutes%60;
  const time=[h?h+' h':'',m?m+' min':''].filter(Boolean).join(' ');
  draw(time || data.activeDays+(data.activeDays===1?' dia':' dias'),540,880,106,ivory);
  draw(time?'Tempo de tela estimado':'Com atividade registrada',540,936,32,gold);
  ctx.strokeStyle='#6d546a';
  ctx.lineWidth=2;
  ctx.setLineDash([9,11]);
  ctx.beginPath(); ctx.moveTo(76,997); ctx.lineTo(1004,997); ctx.stroke();
  const stats = [
    [data.movies,data.movies===1?'Filme avaliado':'Filmes avaliados'],
    [data.series,data.series===1?'Série avaliada':'Séries avaliadas'],
    [data.watched,data.watched===1?'Episódio visto':'Episódios vistos'],
  ] as const;
  stats.forEach(([n,label],i)=>{
    draw(n.toLocaleString('pt-BR'),215+i*325,1110,75,ivory,270);
    draw(label,215+i*325,1162,29,'#d7ccde',286);
  });
  const footer=[data.activeDays+(data.activeDays===1?' dia ativo':' dias ativos')];
  if(data.averageRating!=null) footer.push('Média '+data.averageRating.toLocaleString('pt-BR',{minimumFractionDigits:1}));
  draw(footer.join('    •    '),540,1280,33,gold);
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
  if (!blob) throw new Error('Imagem indisponível');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='LMS-Filmes-'+data.year+'.png';
  a.click();
  window.setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
