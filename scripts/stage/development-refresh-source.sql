-- Read-only, FCA live tenant only. Run inside SET TRANSACTION READ ONLY
-- after independently verifying the serving live DB fingerprint and endpoint.
-- No personal IDs, titles, free text, dates, files or addresses leave source.
WITH source AS (
  SELECT id FROM public."Tenant" WHERE key = 'fc-allschwil' AND status = 'ACTIVE'
    AND current_database() = 'neondb' AND current_setting('transaction_read_only') = 'on'
), strategies AS (
  SELECT s.id, row_number() OVER (ORDER BY s.id)::int n, s.priority::text priority, s.lifecycle
  FROM public."ClubStrategy" s JOIN source ON source.id = s."tenantId"
  WHERE s."scopeType" = 'CLUB'
), targets AS (
  SELECT t.id, row_number() OVER (ORDER BY t.id)::int n, t.category::text category,
    t.status::text status, t.period::text period, t.priority::text priority
  FROM public."Target" t JOIN source ON source.id = t."tenantId"
  WHERE t."visibilityScope" <> 'PRIVATE'
), meetings AS (
  SELECT m.id, row_number() OVER (ORDER BY m.id)::int n, m.status::text status,
    m."visibilityScope" = 'ORGANISATION' AS shared
  FROM public."Meeting" m JOIN source ON source.id = m."tenantId"
  WHERE m."visibilityScope" <> 'PRIVATE'
), tasks AS (
  SELECT row_number() OVER (ORDER BY t.id)::int n, t.status::text status, t.priority::text priority,
    g.n AS target, m.n AS meeting
  FROM public."Task" t JOIN source ON source.id = t."tenantId"
  LEFT JOIN targets g ON t."contextType" = 'TARGET' AND t."contextId" = g.id
  LEFT JOIN meetings m ON t."contextType" = 'MEETING' AND t."contextId" = m.id AND m.shared
  WHERE t."visibilityScope" = 'CLUB'
    AND (t."contextType" IS NULL OR g.n IS NOT NULL OR m.n IS NOT NULL)
), links AS (
  SELECT s.n strategy, t.n target, row_number() OVER (PARTITION BY s.id ORDER BY l."sortOrder", t.id)::int position
  FROM public."ClubStrategyFocusTarget" l JOIN source ON source.id = l."tenantId"
  JOIN strategies s ON s.id = l."clubStrategyId" JOIN targets t ON t.id = l."targetId"
)
SELECT jsonb_build_object(
  'strategies', (SELECT coalesce(jsonb_agg(jsonb_build_object('n',n,'priority',priority,'lifecycle',lifecycle) ORDER BY n),'[]') FROM strategies),
  'targets', (SELECT coalesce(jsonb_agg(jsonb_build_object('n',n,'category',category,'status',status,'period',period,'priority',priority) ORDER BY n),'[]') FROM targets),
  'meetings', (SELECT coalesce(jsonb_agg(jsonb_build_object('n',n,'status',status) ORDER BY n),'[]') FROM meetings),
  'tasks', (SELECT coalesce(jsonb_agg(to_jsonb(tasks) ORDER BY n),'[]') FROM tasks),
  'links', (SELECT coalesce(jsonb_agg(to_jsonb(links) ORDER BY strategy,position),'[]') FROM links)
) AS snapshot FROM source
WHERE (SELECT count(*) FROM strategies) <= 1000 AND (SELECT count(*) FROM targets) <= 1000
  AND (SELECT count(*) FROM meetings) <= 1000 AND (SELECT count(*) FROM tasks) <= 2000
  AND (SELECT count(*) FROM links) <= 5000;
