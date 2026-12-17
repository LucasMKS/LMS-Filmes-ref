# Integração entre LMS Filmes ref e LifeOS ref

O LMS é a referência de quais séries acompanhar. A fila do LMS e o histórico de episódios no LifeOS têm funções diferentes.

| Ação | LMS Filmes | LifeOS |
| --- | --- | --- |
| Adicionar uma série sem nota | Watchlist ativa | Disponível para acompanhar |
| Avaliar ou alterar a nota da série | Sai da fila e da roleta, aparece em **Acompanhando** | Continua acompanhada, sem inventar episódios vistos |
| Rever ou adiar uma série com nota | Continua em **Acompanhando** | Usa as preferências locais de revisão e adiamento |
| Parar de acompanhar | Sai da lista, conserva a nota | Sai da fila após a sincronização. O histórico não é apagado por essa ação |
| Voltar a acompanhar ou salvar uma nova nota | Volta para **Acompanhando** | Recupera o acompanhamento |
| Avaliar um filme | Sai da watchlist | Não cria acompanhamento de série |

## Dados anteriores

Na primeira inicialização do novo backend do LMS, [a migração](backend/src/main/resources/db/series-tracking-v1.sql) usa o par de usuário e série com nota em `ratings_series`. Ela atualiza registros ativos ou sem status para `COMPLETED`, conserva as datas de inclusão e cria vínculos ausentes com a data da avaliação. Preserva registros `DROPPED`. A marca `series-tracking-v1` em `lms_data_migrations` evita repetir a operação após uma remoção.

**Atenção antes de publicar.** O código antigo excluía fisicamente a linha ao parar de acompanhar. Por isso, uma série com nota e sem linha pode ter sido removida manualmente ou por engano. A migração recupera ambas uma vez. Para medir o impacto antes de iniciar a aplicação, faça backup e confira a consulta de leitura a seguir. Se quiser preservar essas ausências, revise a seleção da migração antes da primeira execução.

```sql
SELECT
    COUNT(*) FILTER (WHERE w.user_id IS NULL) AS vinculos_ausentes,
    COUNT(*) FILTER (WHERE w.user_id IS NOT NULL AND
        COALESCE(w.status, 'PLANNING') IN ('PLANNING', 'PLAN_TO_WATCH', 'WATCHING')) AS ativos_com_nota,
    COUNT(*) FILTER (WHERE w.status = 'DROPPED') AS descartados
FROM ratings_series r
LEFT JOIN watchlist_series w ON w.user_id = r.user_id AND w.serie_id = r.serie_id
WHERE r.rating IS NOT NULL AND r.user_id IS NOT NULL AND btrim(r.serie_id) <> '';
```

O LifeOS deixa de preencher episódios automaticamente a partir de uma nota. Não há como distinguir com segurança os episódios marcados pela lógica antiga dos realmente vistos. A atualização não apaga esses registros. A sincronização manual reconcilia os episódios com a lista do LMS e pode remover marcações locais que não constam em uma resposta válida. Preserve uma cópia do histórico antes de reconciliar dados divergentes.

## Comunicação e publicação

1. Confira o backup e as contagens. Se os dois projetos usarem o mesmo host Docker, ajuste o mapeamento de uma das portas externas 8080. Os dois backends escutam internamente na porta 8080 e precisam compartilhar a rede externa `proxy-network` para usar os nomes dos contêineres. URLs definidas no ambiente têm precedência. A configuração local consultada do LifeOS usa HTTPS para o LMS.
2. Configure a mesma `INTERNAL_SYNC_KEY` exclusiva nos dois servidores. Atualmente existe compatibilidade com a chave JWT se ela for omitida. O LMS usa `LIFEOS_URL` e `LIFEOS_WEBHOOK_ENABLED`. O LifeOS usa `LMSFAVORITE_URL` e `LMSRATING_URL`. Preserve os prefixos do proxy quando usar as URLs públicas.
3. Atualize o backend do LifeOS antes da migração do LMS para impedir que o código antigo preencha todo o histórico de séries recém-recuperadas. Atualize em seguida o backend do LMS e os dois frontends na mesma janela. O LifeOS aceita a rota antiga de episódios quando a nova ainda responde 404 ou 405.
4. Confira em uma conta de teste uma série antiga, outra sem nota e um filme. Verifique o progresso parcial, uma nova avaliação, nova temporada, adiamento, revisão e remoção explícita. O LifeOS reconsulta a fila ao voltar à aba se os dados tiverem mais de dez segundos.

A gravação da nota e o vínculo são transacionais. O frontend usa `PATCH /watchlist/serie/status` para definir o estado. O POST legado alterna inclusão e remoção. O LMS envia eventos após confirmar a transação para `/api/v1/media/internal/webhook`. O LifeOS consulta `GET /watchlist/series` e `POST /watched/episodes/progress` em lotes de até 25 séries. Uma resposta inválida ou indisponível não autoriza apagar dados. Uma lista válida vazia é diferente de uma consulta que falhou.

## Entrega de avisos ao LifeOS

Com a integração habilitada e configurada, o LMS grava cada aviso em `lifeos_outbox` na mesma transação que altera a biblioteca. O envio HTTP só começa depois da confirmação. Um rollback desfaz ambos. O Hibernate cria a tabela e seus índices na inicialização com `ddl-auto: update`. A nova fila não repete a migração das séries e não recria eventos antigos.

Ao parar de acompanhar uma série com status `COMPLETED`, o LMS salva `DROPPED` e omite a série da watchlist, inclusive para o LifeOS. A nota e os episódios são mantidos. Retomar ou salvar uma nova avaliação reativa o vínculo. Remover um item comum da fila continua excluindo o registro da watchlist.

- O endereço, o corpo JSON e a autenticação permanecem iguais. Cada tentativa envia o mesmo `X-LMS-Event-Id`. A chave de integração não é salva na fila.
- Uma resposta 2xx confirma a entrega e remove a linha. Se a resposta se perder, o LMS pode repetir um aviso já aplicado. O LifeOS atual não deduplica pelo cabeçalho. O consumidor deve interpretar as ações como definições de estado e a contagem de revisões como valor absoluto.
- A fila ordena os eventos por conta, tipo de mídia e título. Um erro temporário preserva a ordem desse grupo. A espera começa em 10 segundos, dobra até 15 minutos e persiste após reinícios. Uma reserva interrompida expira em 60 segundos.
- A cada 10 segundos, o LMS verifica pendências. Cada execução processa até 25 avisos. HTTP 400 e 422 isolam a linha para diagnóstico e liberam o grupo. O log inclui identificador, tentativa e código HTTP. O código zero indica falha sem resposta HTTP.
- Com `LIFEOS_WEBHOOK_ENABLED=false`, não são criados novos avisos e as pendências ficam pausadas. Ao reativar, confira se a sincronização manual é necessária para o período desativado.

Para conferir a fila sem mostrar dados de contas, execute uma consulta somente de leitura no banco do LMS.

```sql
SELECT count(*) FILTER (WHERE available_at <= now()) AS prontos,
       count(*) FILTER (WHERE available_at > now()) AS aguardando,
       count(*) FILTER (WHERE available_at IS NULL) AS rejeitados,
       coalesce(max(attempts), 0) AS maior_numero_de_tentativas
FROM lifeos_outbox;
```

Se houver rejeições, compare o identificador do aviso no log com `event_id` e confira o contrato do receptor. Reenviar ações antigas sem verificar o estado atual pode desfazer mudanças recentes.

## Testes locais

- Nos dois backends, execute `mvn.cmd -o test` com as dependências no cache. O [teste da migração](backend/src/test/resources/series-tracking-test.sql) usa tabelas temporárias e rollback. Execute-o somente em PostgreSQL de teste com `psql -X -v ON_ERROR_STOP=1 -f src/test/resources/series-tracking-test.sql` em `backend`.
- No frontend do LMS, execute `npm.cmd test` e `npm.cmd run build`. Com o Chrome instalado, o cenário abaixo usa o Playwright local do LMS e intercepta as APIs.
- No frontend do LifeOS, execute `npm.cmd run build` e `npm.cmd run test:ui -- tests/lms-sync.spec.mjs tests/performance.spec.mjs`.

```powershell
node tests/seriesTracking.browser.mjs
```

## Próximas melhorias sugeridas

- Deduplicar os identificadores dos eventos no LifeOS na mesma transação que aplica cada aviso.
- Separar explicitamente a intenção de acompanhar, o status de exibição e o histórico de cada revisão. O status `DROPPED` já preserva a decisão de parar de acompanhar séries avaliadas.
- Incluir o tipo de mídia na chave única da tabela local `media.user_tracked_media` e nos mapas de sincronização. Hoje um filme e uma série com o mesmo ID do TMDB ainda podem disputar o mesmo registro local. Essa alteração exige uma migração coordenada.
