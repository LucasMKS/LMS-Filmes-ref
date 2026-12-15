-- A marca e os registros pertencem à mesma transação. Não reativar remoções futuras.
CREATE TABLE IF NOT EXISTS lms_data_migrations (
    name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
WITH first_run AS (
    INSERT INTO lms_data_migrations(name) VALUES ('series-tracking-v1')
    ON CONFLICT DO NOTHING RETURNING name
)
INSERT INTO watchlist_series (user_id, serie_id, added_at, status)
SELECT r.user_id, r.serie_id, COALESCE(r.created_at, CURRENT_TIMESTAMP), 'COMPLETED'
FROM ratings_series r CROSS JOIN first_run
WHERE r.rating IS NOT NULL AND r.user_id IS NOT NULL AND btrim(r.serie_id) <> ''
ON CONFLICT (user_id, serie_id) DO UPDATE SET status = 'COMPLETED'
WHERE COALESCE(watchlist_series.status, 'PLANNING') IN ('PLANNING','PLAN_TO_WATCH','WATCHING');
