# LMS Filmes

Catálogo de filmes e séries com listas pessoais, avaliações e histórico de episódios. A ideia é conseguir responder tanto “o que eu vejo hoje?” quanto “em que episódio eu parei?”.

Uma série pode sair da fila de títulos para assistir e passar para **Acompanhando** assim que recebe uma nota. A avaliação e o progresso são independentes. Dar uma nota à série não marca nenhum episódio como visto.

![Estatísticas da biblioteca com distribuição de notas, tempo de tela e avaliações recentes](docs/estatisticas.png)

*Painel gerado pelo [teste de navegador](frontend/tests/dashboard.browser.mjs) com títulos, capas e avaliações fictícios.*

## O que mudou na arquitetura

Na [primeira versão](https://github.com/LucasMKS/LMS-Filmes), catálogo e contas, favoritos, avaliações e e-mail rodavam em quatro serviços. Aqui eles são [módulos de uma aplicação Spring Boot](backend/src/main/java/com/lucasm/lmsfilmes/modules) em Java 21.

```mermaid
flowchart LR
    A["React no navegador"] --> B["Nginx"]
    B --> C["Spring Boot"]
    C --> D["PostgreSQL"]
    C --> E["Redis"]
    C --> F["Catálogo do TMDB"]
    C -->|Notificações via SSE| B
```

A mudança reduziu o número de processos que precisam subir juntos. Em troca, uma alteração em um módulo exige publicar o servidor inteiro.

Um exemplo é o [envio de e-mail](backend/src/main/java/com/lucasm/lmsfilmes/modules/email/listener/EmailEventListener.java). O módulo escuta eventos do Spring no próprio processo, sem o RabbitMQ da versão anterior. A [sincronização com o Life OS](INTEGRACAO-LIFEOS.md) cruza a fronteira entre aplicações e tem seu [próprio mecanismo de entrega](backend/src/main/java/com/lucasm/lmsfilmes/shared/integration).

## Reproduzir o painel sem conta ou chave de API

Com Node.js 22.13 ou superior, npm e Google Chrome, execute os comandos abaixo. As chamadas do navegador usam dados simulados.

```sh
git clone https://github.com/LucasMKS/LMS-Filmes-ref.git
cd LMS-Filmes-ref/frontend
npm ci
npm run build
npm test
node tests/dashboard.browser.mjs
```

O teste salva a imagem acima em `test-results/painel1440.png` e também verifica histórico, filtros e retrospectiva. Para rodar as outras telas, use `npm run test:browser`. Os testes Java ficam em `backend` e rodam com `mvn test`.

## Executar a aplicação completa

Na raiz do repositório, use Docker com Compose e uma chave de API do [TMDB](https://developer.themoviedb.org/docs).

1. Em uma instalação nova, copie [.env.example](.env.example) para `.env`. Se já existe uma instalação, consulte as [notas de atualização](docs/guia.md#atualizar-uma-instalação-existente) antes de alterar o ambiente.
2. Defina `POSTGRES_PASSWORD` e `JWT_SECRET` com valores distintos. Para uma nova chave JWT, use `openssl rand -base64 64` ou equivalente. Preencha `TMDB_API_KEY` para consultar o catálogo e as variáveis de SMTP para enviar e-mails.
3. Confira a rede externa em `docker network ls`. Se ela ainda não existir, rode `docker network create proxy-network`.
4. Valide o arquivo e inicie os serviços.

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Abra [localhost:3000](http://localhost:3000). O [Compose](docker-compose.yml) inicia Nginx, a API, PostgreSQL 16 e Redis 7. As portas 8080 a 8084 apontam para a mesma API por compatibilidade com a versão anterior.

Para integrar o Life OS, use a mesma `INTERNAL_SYNC_KEY` nos dois serviços. Se executar os dois projetos na mesma máquina, ajuste as portas publicadas, pois os dois arquivos Compose usam as mesmas portas por padrão.

O [guia do projeto](docs/guia.md) detalha as recomendações, a instalação como PWA, as sessões, as rotas antigas e os testes de integração.

## Licença

MIT. O projeto usa a API do TMDB e não é endossado nem certificado pelo TMDB.
