export const genres:Record<number,string> = {
  28:'Ação',12:'Aventura',16:'Animação',35:'Comédia',80:'Crime',99:'Documentário',18:'Drama',
  10751:'Família',14:'Fantasia',36:'História',27:'Terror',10402:'Música',9648:'Mistério',10749:'Romance',
  878:'Ficção científica',53:'Suspense',10752:'Guerra',37:'Faroeste',10759:'Ação e aventura',
  10765:'Ficção e fantasia',10764:'Reality',10762:'Infantil',10768:'Guerra e política',10770:'Filme de TV',10763:'Notícias',10766:'Novela',10767:'Talk show',
};
export const genreOptions = {
  movie:[28,12,16,35,80,99,18,10751,14,36,27,10402,9648,10749,878,53,10752,37,10770],
  serie:[10759,16,35,80,99,18,10751,10762,9648,10763,10764,10765,10766,10767,10768,37],
};
for(const options of Object.values(genreOptions))options.sort((a,b)=>genres[a].localeCompare(genres[b],'pt-BR'));
