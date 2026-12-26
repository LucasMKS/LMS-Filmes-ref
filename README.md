# LMS-Filmes-ref 🎬

> **Versão refatorada e ultra-otimizada do ecossistema LMS-Filmes.**
> Desenvolvida seguindo o mesmo padrão de excelência aplicado no `life-os-ref`: **Monólito Modular** em Spring Boot 3.3.4 (Java 21 com Virtual Threads), **In-Memory Event Bus** + **SSE (Server-Sent Events)** substituindo o RabbitMQ, **PostgreSQL**, **Redis Cache** e um **Frontend SPA Ultra-rápido** em React 19 + Vite 6 + Tailwind CSS v4.

---

## ⚡ Principais Otimizações e Diferenciais

| Recurso | LMS-Filmes Original | LMS-Filmes-ref (Novo) |
|---|---|---|
| **Arquitetura Backend** | 4 Microserviços JVM separados + Gateway + Eureka + Config Server | **1 Monólito Modular** em Spring Boot 3 (Java 21) |
| **Consumo de Memória (RAM)** | ~2.5 GB a 3.0 GB | **~400 MB a 550 MB** |
| **Comunicação / Fila** | RabbitMQ Broker externo pesado | **In-Memory Spring Events** (`@EventListener` / `@Async`) + **SSE** (`/notifications/stream`) |
| **Banco de Dados** | MongoDB (legado) / Postgres fragmentado | **PostgreSQL** unificado com índices e transações ACID |
| **Cache de Produção** | Redis disperso | **Redis Cache** com TTLs dedicados por módulo e serialização JSON |
| **Frontend** | Next.js com SSR pesado e build demorado | **SPA Ultrarrápido** (React 19 + Vite 6 + Tailwind v4 + Zustand + TanStack Query) servido via Nginx Alpine |
| **Compatibilidade de APIs** | Portas fragmentadas (`8080`, `8081`, `8082`, `8083`, `8084`) | **100% retrocompatível** (rotas diretas e prefixadas, portas e network aliases emulados) |

---

## 🧱 Arquitetura Monolítica Modular

O backend foi unificado em módulos com baixo acoplamento e alta coesão:

```
backend/src/main/java/com/lms/filmes/
├── core/
│   ├── config/             # CORS, Redis Cache, WebClient TMDB, Virtual Threads
│   ├── exception/          # Handlers globais de erro
│   └── security/           # JWT Stateless Filter, Contexto do Usuário
├── shared/event/           # Eventos desacoplados em memória (UserRegistered, CatalogSync, etc.)
└── modules/
    ├── auth/               # Registro, sessão do navegador, JWT e recuperação de senha
    ├── catalog/            # Integração TMDB de Filmes, Séries, Temporadas e Atores
    ├── rating/             # Avaliações (0.5-10), resenhas, rewatch count, balanço e dashboard
    ├── favorite/           # Favoritos (filmes, séries, atores), Watchlist, Listas customizadas
    ├── notification/       # Gerenciador SSE (Server-Sent Events) e Sessão Pipoca às 18:30
    └── email/              # Disparo de e-mails assíncronos (Thymeleaf templates)
```

---

## 🔌 Compatibilidade Total com outros Serviços (ex: life-os-ref)

O LifeOS pode acessar a API pelo proxy HTTPS ou pela rede Docker compartilhada. O endereço interno e os aliases dos contêineres continuam disponíveis.

- **Aliases no Docker Compose:** `lmsfilmes`, `lmsfavorite`, `lmsrating`, `lms-email`, `lms-backend`, `gateway`.
- As portas diretas da API (`8080` a `8084`) usam `127.0.0.1` por padrão. Se um cliente externo ainda as usa, migre para o proxy ou configure `API_BIND_IP` com o IP da interface privada que atende esse cliente.
- **Prefixos de rotas suportados:**
  - `/movies/**`, `/lms-filmes/movies/**`, `/lmsfilmes/movies/**`
  - `/series/**`, `/lms-filmes/series/**`, `/lmsfilmes/series/**`
  - `/rate/**`, `/lms-rating/rate/**`, `/lmsrating/rate/**`
  - `/favorite/**`, `/lms-favorite/favorite/**`, `/lmsfavorite/favorite/**`
  - `/watchlist/**`, `/lms-favorite/watchlist/**`

---

## 🚀 Como Executar

### Pré-requisitos
- Docker e Docker Compose instalados
- Uma chave de API gratuita do TMDB ([The Movie Database](https://developer.themoviedb.org/docs))

### 1. Configurar Variáveis de Ambiente
Em uma instalação nova, copie o modelo para `.env`. Preserve o arquivo existente em uma atualização.
```bash
cp .env.example .env
```
Preencha `POSTGRES_PASSWORD` e `JWT_SECRET` com valores distintos e exclusivos do ambiente. O Compose exige ambos. Para uma instalação nova, use um gerenciador de senhas e gere a chave JWT com `openssl rand -base64 64` ou equivalente. Configure `TMDB_API_KEY` e, para envio de e-mails, as credenciais SMTP. Para integrar ao LifeOS, use uma `INTERNAL_SYNC_KEY` exclusiva e igual nos dois serviços.

#### Atualização de uma instalação existente

O fluxo atual do GitHub Actions atualiza as imagens com o Compose que já está na VPS. Compare o `docker-compose.yml` do servidor com o do repositório antes de aplicar mudanças de infraestrutura. Preserve os volumes e as configurações específicas do servidor. Confira os acessos diretos às portas da API e do banco antes de recriar os contêineres.

- O PostgreSQL e o Redis passam a [publicar suas portas](https://docs.docker.com/engine/network/port-publishing/) em `127.0.0.1`. Os serviços da rede Docker continuam usando os nomes internos.
- Alterar `POSTGRES_PASSWORD` no arquivo não troca a senha em um [banco já inicializado](https://github.com/docker-library/docs/blob/master/postgres/README.md#environment-variables). Se o ambiente ainda usa uma senha de exemplo, coordene a troca no PostgreSQL e nos clientes após o backup.
- Alterar `JWT_SECRET` invalida as sessões existentes. Se a integração ainda depende dessa chave, configure a chave de sincronização em ambos os serviços antes de trocar a chave JWT.

### 2. Subir Tudo com Docker Compose
A rede externa `proxy-network` deve existir. Se for uma instalação nova sem essa rede, crie-a com `docker network create proxy-network`.

```bash
docker compose config --quiet
docker compose up -d --build
```

O compose inicializa:
1. `lms-postgres`: PostgreSQL 16 na porta `5432`
2. `lms-redis`: Redis 7 Alpine na porta `6379`
3. `lms-backend`: Monólito Modular Spring Boot na porta `8080` (e aliases de microserviços)
4. `lms-frontend`: SPA React + Vite no Nginx na porta `3000` (ou `80`)

Acesse no navegador:
👉 **http://localhost:3000**

---

## 💻 Desenvolvimento Local

### Backend (Spring Boot 3)
```bash
cd backend
mvn spring-boot:run
```
Requer JDK 21, PostgreSQL e Redis em execução. Ao iniciar diretamente pelo Maven, defina no ambiente `JWT_SECRET` e `POSTGRES_PASSWORD` (ou `POSTGRES_PASS`) e use endereços de banco e cache acessíveis pelo host.

### Frontend (React 19 + Vite)
```bash
cd frontend
npm.cmd install
npm.cmd run dev
```
Acesse: `http://localhost:5173`
Proxy reverso para a API já pré-configurado no `vite.config.ts`.

---

## Sessões e limites de autenticação

A interface usa o proxy da mesma origem em `/api`. Em produção, sirva o app por HTTPS. Para desenvolvimento, use `localhost` com o proxy do Vite. O navegador precisa aceitar cookies `Secure`. As origens CORS devem ser explícitas em `CORS_ALLOWED_ORIGINS`. Curingas não são aceitos.

- Login e cadastro da interface enviam `X-LMS-Session: start`. A resposta traz o perfil e define um cookie `__Host-lms_session` com o JWT, `HttpOnly`, `Secure` e `SameSite=Lax`. O marcador público `__Host-lms_sid` identifica a sessão. A API confere o cabeçalho `X-LMS-Session` com o identificador assinado no JWT para ler ou alterar dados privados via cookie. O catálogo público não precisa desse cabeçalho.
- Na primeira abertura, a interface tenta migrar o cookie antigo `auth_token` pelo servidor quando o ID do perfil local confere. A troca conserva o vencimento original. Se ela falhar, entre novamente. A saída limpa os cookies no navegador. O backend continua sem uma lista de revogação de JWTs já emitidos.
- Integrações podem continuar solicitando o login sem o cabeçalho da interface e usando `Authorization: Bearer`. A API devolve 401 para sessão ausente ou inválida e 403 para operações sem permissão. Somente o administrador pode publicar notificações gerais.
- Por minuto e por instância, a API permite 10 tentativas de login por identificador e 3 tentativas por e-mail para cada operação de cadastro ou recuperação. Cada operação de autenticação também admite até 60 solicitações por endereço de origem visto pelo servidor. Um proxy compartilhado pode agrupar várias pessoas nesse limite. O excesso recebe 429 e `Retry-After`. Reiniciar a instância limpa os contadores.

## Perfil e preferências

Abra **Perfil** no menu da conta ou em **Mais** no celular. A página `/perfil` reúne o histórico, as estatísticas, a retrospectiva e os atalhos da biblioteca.

- Em **Categorias ocultas**, marque os gêneros e selecione **Salvar alterações**. Se um título tiver qualquer gênero oculto, ele sai das grades, da busca, das sugestões e das filmografias. Os registros continuam salvos, os totais estatísticos são preservados e links diretos ainda funcionam. Títulos sem gêneros identificados podem continuar visíveis.
- **Ocultar avaliados ao explorar** define o padrão nos catálogos, nas filmografias e nas sugestões de títulos semelhantes. Nos catálogos e nas listas de atores, uma escolha explícita no filtro vale para aquela URL. **Ocultar o destaque** e **Reduzir animações** são independentes.
- Para voltar a exibir um gênero, remova a marca e salve. **Restaurar padrão** prepara a redefinição destas preferências e só entra em vigor ao salvar. As opções específicas de **Para você** são mantidas.
- `GET /rate/preferences` e `PUT /rate/preferences` leem e gravam as preferências da conta conectada em uma entrada própria na tabela `recommendation_profiles`. Os relatórios, o histórico e as capas de listas só precisam buscar cartões em lote para identificar gêneros quando há exclusões.

## Recomendações personalizadas

Abra **Para você** nos catálogos de filmes e séries, no menu da conta ou em **Mais** no celular. O acesso exige login. A página `/para-voce` começa em filmes e `/para-voce?tipo=series` abre séries. Os filtros de gênero e nota mínima do TMDB ficam na URL.

- Cada rodada usa até seis referências positivas. A seleção intercala posições de uma amostra de até 48 títulos de todo o histórico elegível. Cada abertura ou clique em **Variar sugestões** renova a amostra. O parâmetro `seed` mantém a ordem entre páginas da mesma seleção. Entram notas a partir de 7 e favoritos sem nota. Favoritos, reprises e data de avaliação influenciam a ordem. A cada rodada, as sugestões em comum com uma obra avaliada de 0 a 4 perdem prioridade.
- **Personalizar → Gêneros** salva preferências na conta, separadas por filmes e séries. **Mostrar mais** prioriza o gênero e permite buscar títulos dele. **Normal** mantém o equilíbrio automático. **Mostrar menos** deixa pelo menos nove outras sugestões entre duas do gênero, exceto quando você filtra por ele. **Não recomendar** exclui o gênero mesmo quando é secundário.
- Abra **…** em um título para escolher **Mostrar mais como este** ou **Não tenho interesse**. A primeira ação adiciona uma referência e a segunda remove o título das sugestões. Ambas ajustam a ordem de obras com gêneros em comum. Em **Personalizar → Títulos**, você pode desfazer as últimas 200 escolhas de cada categoria. **Ocultar sugestão** guarda até 200 IDs por conta e categoria só neste navegador. Essas ações não alteram avaliações, watchlist ou LifeOS.
- Só entram títulos já lançados. A seleção exclui avaliações, favoritos ativos, registros da watchlist e séries com progresso ou avaliações de temporadas e episódios. O navegador alterna gêneros e preserva a ordem das rodadas já abertas. A tela mostra um destaque e até 12 cartões por vez.
- O servidor consulta até seis fontes positivas, uma de descoberta e uma de comparação por nota baixa. Se pelo menos dois terços de 12 ou mais opções compartilham um gênero, ou se os bloqueios retiraram todas, ele pode complementar a seleção com populares. A consulta extra tem até 800 ms dentro do limite de cinco segundos por rodada. A seleção aproveita respostas parciais.
- `GET /rate/recommendations` aceita `type` (`movie` ou `serie`) e `page` (1 a 8). A primeira página inclui as preferências. `PUT /rate/recommendations/genres` e `PUT /rate/recommendations/feedback` recebem o mesmo `type` e usam a conta autenticada. A tabela `recommendation_profiles` é criada pelo Hibernate com `ddl-auto: update`. As respostas usam `Cache-Control: no-store`. Apenas dados públicos de catálogo usam o cache compartilhado. A aplicação não envia comentários, notas ou identificação da conta ao TMDB.

## Aplicativo instalável (PWA)

Use **Instalar app** no menu da conta ou em **Mais** no celular. Visitantes pelo computador encontram a opção no rodapé. Se o navegador não oferecer a instalação direta, a tela mostra instruções. No [Safari do iPhone](https://support.apple.com/pt-br/guide/iphone/iph42ab2f3a7/ios), use **Compartilhar → Adicionar à Tela de Início**.

- O [manifesto](frontend/public/app.webmanifest) abre o catálogo em janela própria e oferece atalhos para **Para você**, **Watchlist**, **Séries** e **Atores** em dispositivos compatíveis. Para testar, use o build de produção em HTTPS ou localhost. O servidor de desenvolvimento não registra o service worker. Consulte os [requisitos de instalação da MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).
- Em **Perfil → App neste dispositivo**, escolha a tela inicial do aplicativo instalado. A escolha fica salva neste navegador por conta. A abertura pela raiz em modo instalado usa essa escolha quando há uma sessão. Um link específico, um atalho, uma recarga ou a navegação no site mantêm o destino original.
- O [service worker](frontend/sw.js) guarda apenas a [tela de reconexão](frontend/public/offline.html) e o [script de tentativa](frontend/public/offline.js). Ao detectar a volta da conexão, a tela verifica o acesso ao site e tenta reabrir a URL original. O botão **Tentar novamente** testa a conexão e informa se o site continua indisponível, preservando a URL e os filtros. As tentativas automáticas são limitadas e pausam em segundo plano. O catálogo e a biblioteca exigem internet. Alterações offline não entram em fila.
- O Vite calcula a versão automaticamente a partir do build. Se surgir uma atualização com o aplicativo aberto, **Atualizar** recarrega apenas a aba que aceitou. **Depois** fecha o aviso. Use **Perfil → App neste dispositivo** para verificar atualizações ou aplicar a versão adiada. Enquanto houver preferências em edição, salve ou desfaça as mudanças antes de atualizar. A ativação preserva caches de outros aplicativos.

## Atores e filmografias

Em **Atores → Minhas listas**, use o nome da lista para trocar ou criar uma lista. **Adicionar atores** permite incluir várias pessoas sem reabrir a busca. O menu **…** reúne as ações de edição, limpeza e exclusão. A aba **Atores** permite buscar, ordenar, copiar nomes e desfazer uma remoção individual.

- **Produções** busca por título, pessoa ou personagem. Em **Categorias**, inclua um ou mais gêneros e exclua os que quiser evitar. Basta corresponder a um dos incluídos. As exclusões têm prioridade. Remova uma tag no **×** ou use **Limpar filtros**. A filmografia individual mostra apenas gêneros presentes no tipo de mídia selecionado.
- A URL conserva a lista, a aba, as buscas e os filtros após recarregar. A rota de listas exige autenticação e a conta só tem acesso às próprias listas. **Buscar atores** pesquisa pessoas no TMDB sem baixar as filmografias da lista.
- **Sortear título** está disponível tanto em **Produções** quanto em **Atores**. Em Produções, o sorteio começa com os filtros da página. Em Atores, considera a lista inteira e as preferências de perfil. Sem atores marcados, participa toda a lista. Com dois ou mais, escolha **Qualquer um** ou **Todos juntos**. Ao incluir categorias, basta que o título pertença a uma delas.
- O sorteio usa a filmografia completa disponível e mostra quantos títulos atendem à combinação. **Sortear outro** evita repetições até esgotar as opções. **Editar filtros** recupera a seleção. As escolhas feitas na janela valem apenas para esse sorteio e preservam a URL da lista.
- As filmografias são consultadas em grupos de até três pessoas, com reaproveitamento temporário de créditos públicos. Uma falha parcial permite tentar novamente sem perder os resultados carregados.
- Nos catálogos de filmes e séries, o destaque se recolhe ao filtrar e reaparece ao limpar. A transição respeita a preferência de movimento reduzido do dispositivo.

## Estatísticas

Acesse `/estatisticas` por **Perfil → Estatísticas** ou por **Minhas avaliações**. O painel exige login. Para ver os títulos de uma faixa de notas, selecione a barra correspondente. O ano da avaliação e o tipo de título ficam na URL e podem ser combinados com o filtro de ano de lançamento em **Minhas avaliações**.

- A média geral usa uma nota por título. As reprises não alteram o peso da nota.
- O tempo estimado considera 120 minutos por filme ou reprise e 45 minutos por episódio marcado como visto. Como as reprises de filmes não têm data própria, entram no ano da avaliação original. Uma série avaliada sem episódios marcados não acrescenta minutos.
- As avaliações recentes e a distribuição usam a data da primeira avaliação. A biblioteca mostra a fila e as listas atuais, qualquer que seja o ano selecionado. O total de listas inclui as de atores.
- `GET /rate/dashboard/stats` aceita o parâmetro opcional `year`. A resposta mantém `totalMovies` como número de exibições e usa `totalMoviesRated` para filmes distintos. O resumo não faz consultas ao TMDB.

## Retrospectiva anual

Abra **Retrospectiva** em **Perfil** ou no painel de estatísticas. A página `/retrospectiva` abre o ano mais recente com atividade. Para escolher outro, use o seletor ou um link como `/retrospectiva?ano=2025`.

- Percorra os capítulos pelos botões, pelas setas do teclado ou deslizando para os lados. As maiores notas e as séries mais vistas aparecem quando há dados para cada ranking. Selecione um mês no gráfico para ver o total de atividades e dias ativos.
- O tempo estimado segue a fórmula das estatísticas. As notas são as atuais, atribuídas ao ano da primeira avaliação. O ranking de séries mais vistas conta episódios marcados como vistos.
- Em **Notas**, escolha entre **Filmes**, **Séries**, **Temporadas** e **Episódios**. Cada categoria com avaliações mostra até três destaques. Em caso de empate, a data de avaliação mais recente tem prioridade. Temporadas e episódios usam suas próprias notas e têm links diretos. A média geral considera só filmes e séries.
- Cada avaliação de filme, série, temporada ou episódio e cada marcação como visto contam como uma atividade. A sequência de dias consecutivos considera apenas o ano selecionado. Reprises sem data própria não criam dias ativos. A retrospectiva reflete os registros ainda presentes na conta.
- **Baixar pôster** gera um PNG de 1080 × 1350 no navegador com a arte local e os números da conta, sem dados de identificação, nomes de títulos ou comentários.
- `GET /rate/dashboard/retrospective` exige login, aceita `year` opcional e responde com `Cache-Control: no-store`. A consulta usa o catálogo local. Ao abrir um ranking, o navegador completa nomes e capas ausentes com os cartões públicos em lote. Se o catálogo estiver indisponível, o título continua acessível pelo número.

## Histórico de atividades

Histórico, Estatísticas e Retrospectiva completam nomes provisórios e capas ausentes em lotes. Um nome como `Item 42` só é provisório se o ID do título também for 42. Episódios e temporadas reaproveitam a ficha da série. O histórico pode exibir as atividades antes de receber as capas. Quando há gêneros ocultos, a mesma consulta fornece os dados do filtro e dos cartões.

Acesse `/historico` por **Perfil → Histórico** ou por **Ver histórico** no painel. O total de episódios vistos também abre o histórico com o ano do painel. Os filtros de ano e atividade ficam na URL, como em `/historico?ano=2025&tipo=vistos`. Selecione um episódio para abrir a temporada diretamente nele.

- A lista reúne as avaliações de filmes, séries, temporadas e episódios e as marcações de episódios vistos. Mostra os registros atuais da conta. Ao apagar uma avaliação ou desmarcar um episódio, a atividade correspondente deixa de aparecer.
- A data é a da primeira avaliação ou da marcação como visto. Alterar a nota mantém a data original e mostra a nota atual. As reprises de filmes e séries aparecem como contagem junto à avaliação, pois não têm datas individuais.
- `GET /rate/dashboard/history` usa a conta autenticada. Aceita `year`, `type` (`all`, `movie`, `serie`, `season`, `episode` ou `watched`) e o `cursor` devolvido em `nextCursor`. Retorna até 24 atividades e, na primeira página, os anos disponíveis. Os títulos e as capas vêm do catálogo local. Registros sem data são omitidos.

## Biblioteca e notificações

Na watchlist e nos favoritos, **Todos** permite escolher entre **Grade única** e **Separar por tipo**. A grade única ordena filmes e séries juntos e identifica o tipo na capa. A nota positiva do TMDB aparece no canto superior esquerdo da capa, inclusive na roleta da watchlist. A nota pessoal continua junto do ano.

Os filtros da watchlist, dos favoritos, das avaliações, de Minhas listas e do conteúdo de cada lista ficam na URL. Recarregar a página mantém a seleção. A busca da biblioteca usa `q`, a ordenação usa `ordem` e a nota mínima do TMDB usa `tmdb`. O texto da busca fica visível em links compartilhados.

Ao voltar de uma ficha, o navegador tenta restaurar a posição, o foco no cartão e o número de itens exibidos. Essa memória é limitada às últimas 50 visitas da aba e é descartada ao recarregar ou trocar de conta. A lista pode mudar se um título for removido ou se os dados forem atualizados.

- Para montar cartões, a interface consulta `GET /movies/batch?view=card&ids=7,42` e `GET /series/batch?view=card&ids=7,42`. Cada lote aceita até 40 IDs. A resposta traz `items` por ID e uma lista `failed` de falhas temporárias. Sem `view=card`, a API continua retornando o mapa original com até 250 IDs.
- Na watchlist e nos favoritos, a ordem de inclusão usa os dados da própria lista. A grade começa com 24 títulos por seção e solicita os cartões em lotes de até 40 conforme a rolagem. Busca, filtros de catálogo, ordenação por título, estreia ou nota e roleta consultam também os itens necessários fora da tela. A contagem de estreias futuras aparece quando todos os títulos ativos foram consultados.
- As capas dos cartões usam carregamento sob demanda e larguras de 185, 342 ou 500 pixels, conforme o espaço e a densidade da tela. O navegador pode adiar a renderização dos cartões fora da tela sem remover seus links da página.
- O navegador reaproveita até 400 cartões públicos de cada tipo por cinco minutos em memória e prioriza os acessados recentemente. Notas pessoais e vínculos com o LifeOS ficam fora desse cache. Na watchlist, a aba **Acompanhando** carrega as fichas ao abrir ou quando um filtro precisa delas.
- Às 18h30 no horário do servidor, a Sessão Pipoca transmite apenas um número para o sorteio. Cada navegador com sessão ativa escolhe entre os filmes pendentes e sem avaliação da própria conta. Com categorias ocultas, o navegador confere até 40 candidatos em um único lote e dispensa o aviso se nenhum for elegível. O envio manual por `POST /notifications/broadcast` e seus aliases exige `ROLE_ADMIN`.
- O Nginx serve a aplicação, a API em `/api/` e os eventos em `/notifications/stream` na mesma origem. Para uma instalação com `VITE_API_URL` em outro domínio, inclua a origem da API em `connect-src` no arquivo `frontend/nginx.conf` e confira a configuração de CORS.

## Testes locais

Com JDK 21, Maven, Node 22.13 ou superior e Chrome instalados, execute a partir da raiz do projeto no PowerShell.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run build
npm.cmd test
npm.cmd run test:browser
Set-Location ../backend
$env:LMS_BROWSER_TESTS = 'true'
mvn.cmd verify
```

Com `LMS_BROWSER_TESTS=true`, o Maven também abre a interface compilada no navegador e testa o login, a leitura e a alteração de preferências e a saída contra uma API Spring local. O teste usa uma conta simulada, porta 4199 para a interface e porta aleatória para a API. Não usa banco de produção. Para testar só o backend, execute `mvn.cmd test` sem essa variável.

O fluxo do GitHub Actions executa as suítes das duas partes antes de publicar imagens, mesmo quando só uma delas mudou. As suítes de navegador usam Chromium no CI.

Os testes de navegador usam o build local e dados simulados. Os testes de recomendações verificam a separação por conta e tipo, diversidade, preferências, filtros, rolagem, falhas parciais e armazenamento bloqueado. A suíte do PWA usa um perfil temporário do Chrome, verifica o manifesto, o cache, a reconexão e a atualização entre abas sem instalar o aplicativo. A suíte de atores cobre filtros, perfis, edição de listas, sorteio por elenco e categoria e recuperação de falhas parciais. A suíte do catálogo aplica a política de conteúdo do Nginx ao servidor de testes e verifica o carregamento de imagens e do trailer simulado.

---

## 📄 Licença
Distribuído sob a licença MIT.
