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

## Testes locais

- Nos dois backends, execute `mvn.cmd -o test` com as dependências no cache. O [teste da migração](backend/src/test/resources/series-tracking-test.sql) usa tabelas temporárias e rollback. Execute-o somente em PostgreSQL de teste com `psql -X -v ON_ERROR_STOP=1 -f src/test/resources/series-tracking-test.sql` em `backend`.
- No frontend do LMS, execute `npm.cmd test` e `npm.cmd run build`. Com o Chrome instalado, o cenário abaixo aproveita o Playwright do LifeOS na pasta vizinha e intercepta as APIs.
- No frontend do LifeOS, execute `npm.cmd run build` e `npm.cmd run test:ui -- tests/lms-sync.spec.mjs tests/performance.spec.mjs`.

```powershell
$env:NODE_PATH = (Resolve-Path ../../life-os-ref/frontend/node_modules).Path
node tests/seriesTracking.browser.mjs
```

## Próximas melhorias sugeridas

- Registrar eventos pendentes na mesma transação, com identificador único e novas tentativas. Hoje uma indisponibilidade pode atrasar a atualização até a próxima consulta.
- Separar explicitamente a intenção de acompanhar, o status de exibição e o histórico de cada revisão. Guardar também a decisão de parar de acompanhar.
- Incluir o tipo de mídia na chave única da tabela local `media.user_tracked_media` e nos mapas de sincronização. Hoje um filme e uma série com o mesmo ID do TMDB ainda podem disputar o mesmo registro local. Essa alteração exige uma migração coordenada.
