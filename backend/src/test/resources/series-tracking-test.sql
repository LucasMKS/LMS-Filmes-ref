-- Somente tabelas temporárias em uma sessão isolada.
BEGIN;
CREATE TEMP TABLE lms_data_migrations(name text PRIMARY KEY);
CREATE TEMP TABLE ratings_series(user_id bigint, serie_id text, rating float, created_at timestamp);
CREATE TEMP TABLE watchlist_series(user_id bigint, serie_id text, status text, added_at timestamp, UNIQUE(user_id,serie_id));
INSERT INTO watchlist_series VALUES (1,'11','PLANNING','2020-01-01'), (2,'11','WATCHING',NULL),
 (1,'12','DROPPED',NULL), (1,'13',NULL,NULL), (1,'14','WATCHING',NULL), (1,'16','PLAN_TO_WATCH',NULL);
INSERT INTO ratings_series VALUES (1,'11',9,NULL),(1,'12',6,NULL),(1,'13',8,NULL),(1,'14',7,NULL),
 (1,'15',10,'2022-01-01'),(1,'16',9,NULL),(2,'17',NULL,NULL);
\ir ../../main/resources/db/series-tracking-v1.sql
DO $$ BEGIN
 IF (SELECT count(*) FROM watchlist_series WHERE user_id=1 AND status='COMPLETED') <> 5
    OR NOT EXISTS (SELECT 1 FROM watchlist_series WHERE user_id=1 AND serie_id='11' AND added_at='2020-01-01')
    OR NOT EXISTS (SELECT 1 FROM watchlist_series WHERE user_id=1 AND serie_id='15' AND added_at='2022-01-01')
    OR NOT EXISTS (SELECT 1 FROM watchlist_series WHERE user_id=2 AND serie_id='11' AND status='WATCHING')
    OR NOT EXISTS (SELECT 1 FROM watchlist_series WHERE serie_id='12' AND status='DROPPED')
    OR EXISTS (SELECT 1 FROM watchlist_series WHERE serie_id='17')
 THEN RAISE EXCEPTION 'Falha na migração'; END IF;
END $$;
DELETE FROM watchlist_series WHERE user_id=1 AND serie_id='15';
\ir ../../main/resources/db/series-tracking-v1.sql
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM watchlist_series WHERE user_id=1 AND serie_id='15')
 THEN RAISE EXCEPTION 'A migração recuperou uma remoção explícita'; END IF;
END $$;
ROLLBACK;
