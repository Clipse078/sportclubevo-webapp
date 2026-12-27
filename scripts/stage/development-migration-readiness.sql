-- Read-only incident diagnostic for the deployed Vereinsentwicklung routes.
-- Verify the actual STAGE binding, database identity, spend and safeguards first.
-- No rows, REVIEW, or errors stop the operation. This is not a migration.
WITH isolated AS (
  SELECT 1 WHERE current_database() = 'sce_acceptance'
    AND current_schema() = 'public'
    AND EXISTS (SELECT 1 FROM public."Tenant" WHERE id = 'sce-stage-fca' AND key = 'fc-allschwil-stage' AND status = 'ACTIVE')
    -- Only the three exact, documented bootstrap fixtures may coexist.
    AND NOT EXISTS (SELECT 1 FROM public."Tenant" WHERE status = 'ACTIVE' AND (id,key) NOT IN (
      ('sce-stage-fca','fc-allschwil-stage'),
      ('sce-acceptance-tenant-alpha','sce-acceptance-club-alpha'),
      ('sce-acceptance-tenant-beta','sce-acceptance-club-beta'),
      ('sce-acceptance-tenant-attention','sce-acceptance-club-attention')
    ))
), expected(name, digest, expected_objects) AS (
  VALUES ('20261224173000_development_order', '7f7c1951cdde9a876cc6725a80d0298f1abe71cccfd399da1d17aba93d779cf3', 2),
         ('20261225064000_development_priorities', '86ed8adbf1d9e1412779b9888ed632a489a117891917c76c82903269a97f4148', 2)
), columns AS (
  SELECT c.relname AS tbl, a.attname AS field, format_type(a.atttypid, a.atttypmod) AS typ,
         a.attnotnull AS required, pg_get_expr(d.adbin, d.adrelid) AS default_value
  FROM pg_catalog.pg_attribute a
  JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
  LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE c.relnamespace = 'public'::regnamespace AND a.attnum > 0 AND NOT a.attisdropped
), history AS (
  SELECT e.name, e.expected_objects, count(m.migration_name) AS attempts,
    count(*) FILTER (WHERE m.finished_at IS NOT NULL AND m.rolled_back_at IS NULL AND m.checksum = e.digest) AS completed
  FROM expected e LEFT JOIN public._prisma_migrations m ON m.migration_name = e.name
  GROUP BY e.name, e.expected_objects
), facts AS (
  SELECT EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)
    AND NOT EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL) AS history_clean,
    to_regclass('public."ClubStrategy"') IS NOT NULL AND to_regclass('public."Target"') IS NOT NULL
      AND (SELECT array_agg(e.enumlabel::text ORDER BY e.enumsortorder) FROM pg_catalog.pg_enum e
           JOIN pg_catalog.pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'TaskPriority' AND t.typnamespace = 'public'::regnamespace)
        = ARRAY['LOW','NORMAL','HIGH','URGENT']::text[] AS prerequisites
  FROM isolated
), objects AS (
  SELECT '20261224173000_development_order' AS name,
    (to_regclass('public."DevelopmentOrder"') IS NOT NULL)::int
      + (EXISTS (SELECT 1 FROM columns WHERE tbl = 'ClubStrategy' AND field = 'lifecycle'))::int AS present,
    (SELECT count(*) = 3 AND count(*) FILTER (WHERE required AND default_value IS NULL AND
       ((field IN ('tenantId','scope') AND typ = 'text') OR (field = 'ids' AND typ = 'text[]'))) = 3
       FROM columns WHERE tbl = 'DevelopmentOrder')
     AND EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = to_regclass('public."DevelopmentOrder"')
       AND contype = 'p' AND pg_get_constraintdef(oid) = 'PRIMARY KEY ("tenantId", scope)')
     AND EXISTS (SELECT 1 FROM columns WHERE tbl = 'ClubStrategy' AND field = 'lifecycle' AND typ = 'text' AND NOT required AND default_value IS NULL)
     AND EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = to_regclass('public."ClubStrategy"') AND contype = 'c'
       AND pg_get_constraintdef(oid) = 'CHECK ((lifecycle = ANY (ARRAY[''Geplant''::text, ''Aktiv''::text, ''Pausiert''::text, ''Abgeschlossen''::text])))') AS definition_ok
  UNION ALL
  SELECT '20261225064000_development_priorities', count(*)::int,
    count(*) FILTER (WHERE required AND typ = '"TaskPriority"' AND default_value = '''NORMAL''::"TaskPriority"') = 2
    FROM columns WHERE tbl IN ('ClubStrategy','Target') AND field = 'priority'
)
SELECT h.name, h.attempts, h.completed, o.present, f.prerequisites, f.history_clean,
  CASE WHEN NOT f.history_clean OR f.prerequisites IS DISTINCT FROM true THEN 'REVIEW'
       WHEN h.attempts = 0 AND o.present = 0 THEN 'ABSENT_CHECK_PREREQUISITES'
       WHEN h.attempts = 1 AND h.completed = 1 AND o.present = h.expected_objects AND o.definition_ok IS TRUE THEN 'PRESENT_CHECK_DEFINITION'
       ELSE 'REVIEW' END AS result
FROM history h JOIN objects o ON o.name = h.name CROSS JOIN facts f ORDER BY h.name;
