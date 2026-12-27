-- Aggregate, SELECT-only. Check the STAGE account, project, endpoints, domain,
-- disabled delivery and spend first. Run in a read-only transaction. Zero rows,
-- SQL errors or REVIEW stop the release. This query never authorises a replay.
WITH isolated AS (
  SELECT 1
  WHERE current_database() = 'sce_acceptance'
    AND current_schema() = 'public'
    AND EXISTS (
      SELECT 1 FROM public."Tenant"
      WHERE id = 'sce-stage-fca' AND key = 'fc-allschwil-stage' AND status = 'ACTIVE'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public."Tenant" WHERE status = 'ACTIVE' AND (id,key) NOT IN (
        ('sce-stage-fca','fc-allschwil-stage'),
        ('sce-acceptance-tenant-alpha','sce-acceptance-club-alpha'),
        ('sce-acceptance-tenant-beta','sce-acceptance-club-beta'),
        ('sce-acceptance-tenant-attention','sce-acceptance-club-attention')
      )
    )
), expected(name, digest) AS (
  VALUES
    ('20261226112100_private_roster_plan_drafts', '4513687706f9e4791d33bc50e3cc83640f249688bf5d91755446a19711839102'),
    ('20261226131500_roster_primary_team', '07723b5235045ca703ee3522b573f956c0e78c26a899f0a763f661a6103cf942')
), history AS (
  SELECT e.name, count(m.migration_name) AS attempts,
         count(*) FILTER (WHERE m.finished_at IS NOT NULL AND m.rolled_back_at IS NULL
           AND m.checksum = e.digest) AS completed
  FROM expected e LEFT JOIN public._prisma_migrations m ON m.migration_name = e.name
  GROUP BY e.name
), facts AS (
  SELECT
    EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL)
      AS history_clean,
    to_regclass('public."RosterPlanDraft"') AS draft,
    to_regclass('public."PlayerSquadMember"') AS member,
    to_regclass('public."TeamSeason"') AS season,
    to_regprocedure('public.clear_ended_roster_primary()') AS clear_primary
  FROM isolated
), indexes AS (
  SELECT indexrelid::regclass AS idx, indrelid, indisvalid AND indisready AS usable, indisunique,
         pg_get_indexdef(indexrelid) AS definition
  FROM pg_catalog.pg_index
), draft_expected_indexes(name, definition) AS (
  VALUES
    ('RosterPlanDraft_pkey', 'CREATE UNIQUE INDEX "RosterPlanDraft_pkey" ON public."RosterPlanDraft" USING btree ("tenantId", "ownerId", "fromSeasonId", "toSeasonId")'),
    ('RosterPlanDraft_ownerId_idx', 'CREATE INDEX "RosterPlanDraft_ownerId_idx" ON public."RosterPlanDraft" USING btree ("ownerId")'),
    ('RosterPlanDraft_fromSeasonId_idx', 'CREATE INDEX "RosterPlanDraft_fromSeasonId_idx" ON public."RosterPlanDraft" USING btree ("fromSeasonId")'),
    ('RosterPlanDraft_toSeasonId_idx', 'CREATE INDEX "RosterPlanDraft_toSeasonId_idx" ON public."RosterPlanDraft" USING btree ("toSeasonId")')
), draft_expected_constraints(name, definition) AS (
  VALUES
    ('RosterPlanDraft_pkey', 'PRIMARY KEY ("tenantId", "ownerId", "fromSeasonId", "toSeasonId")'),
    ('RosterPlanDraft_distinct_seasons', 'CHECK (("fromSeasonId" <> "toSeasonId"))'),
    ('RosterPlanDraft_positive_revision', 'CHECK ((revision > 0))'),
    ('RosterPlanDraft_proposals_array', 'CHECK ((jsonb_typeof(proposals) = ''array''::text))'),
    ('RosterPlanDraft_tenantId_fkey', 'FOREIGN KEY ("tenantId") REFERENCES "Tenant"(id) ON UPDATE CASCADE ON DELETE CASCADE'),
    ('RosterPlanDraft_ownerId_fkey', 'FOREIGN KEY ("ownerId") REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE'),
    ('RosterPlanDraft_fromSeasonId_fkey', 'FOREIGN KEY ("fromSeasonId") REFERENCES "Season"(id) ON UPDATE CASCADE ON DELETE CASCADE'),
    ('RosterPlanDraft_toSeasonId_fkey', 'FOREIGN KEY ("toSeasonId") REFERENCES "Season"(id) ON UPDATE CASCADE ON DELETE CASCADE')
), draft_columns(name, type, default_value) AS (
  VALUES
    ('tenantId', 'text', NULL), ('ownerId', 'text', NULL), ('fromSeasonId', 'text', NULL),
    ('toSeasonId', 'text', NULL), ('proposals', 'jsonb', NULL), ('revision', 'integer', '1'),
    ('updatedAt', 'timestamp(3) without time zone', NULL)
), draft_objects AS (
  SELECT 1 FROM facts WHERE draft IS NOT NULL
  UNION ALL
  SELECT 1 FROM pg_catalog.pg_class
  WHERE relnamespace = 'public'::regnamespace AND relname IN
    ('RosterPlanDraft_pkey','RosterPlanDraft_ownerId_idx','RosterPlanDraft_fromSeasonId_idx','RosterPlanDraft_toSeasonId_idx')
), primary_objects AS (
  SELECT 1 FROM facts WHERE clear_primary IS NOT NULL
  UNION ALL
  SELECT 1 FROM pg_catalog.pg_class
  WHERE relnamespace = 'public'::regnamespace AND relname IN
    ('TeamSeason_id_seasonId_key','PlayerSquadMember_personId_rosterPrimarySeasonId_key')
  UNION ALL
  SELECT 1 FROM pg_catalog.pg_attribute, facts WHERE attrelid = member AND attname = 'rosterPrimarySeasonId' AND NOT attisdropped
  UNION ALL
  SELECT 1 FROM pg_catalog.pg_constraint, facts WHERE conrelid = member
    AND conname IN ('PlayerSquadMember_primary_team_season_fkey','PlayerSquadMember_primary_active_check')
  UNION ALL
  SELECT 1 FROM pg_catalog.pg_trigger, facts WHERE tgrelid = member AND tgname = 'clear_ended_roster_primary'
), state AS (
  SELECT name, attempts, completed, history_clean,
    CASE WHEN name = '20261226112100_private_roster_plan_drafts' THEN
      (SELECT count(*) FROM draft_objects)
    ELSE (SELECT count(*) FROM primary_objects) END AS objects,
    CASE WHEN name = '20261226112100_private_roster_plan_drafts' THEN
      to_regclass('public."User"') IS NOT NULL AND to_regclass('public."Season"') IS NOT NULL
    ELSE member IS NOT NULL AND season IS NOT NULL END AS dependencies,
    CASE WHEN name = '20261226112100_private_roster_plan_drafts' THEN
      (SELECT count(*) FROM pg_catalog.pg_attribute a
       JOIN draft_columns e ON a.attname = e.name
       LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
       WHERE a.attrelid = draft AND NOT a.attisdropped AND a.attnotnull AND a.attgenerated = ''
         AND format_type(a.atttypid, a.atttypmod) = e.type
         AND pg_get_expr(d.adbin, d.adrelid) IS NOT DISTINCT FROM e.default_value) = 7
      AND (SELECT count(*) FROM indexes i JOIN draft_expected_indexes e
         ON i.idx = to_regclass(format('public.%I', e.name)) AND i.definition = e.definition
         WHERE i.indrelid = draft AND i.usable) = 4
      AND (SELECT count(*) FROM pg_catalog.pg_constraint c JOIN draft_expected_constraints e
         ON c.conname = e.name AND pg_get_constraintdef(c.oid) = e.definition
         WHERE c.conrelid = draft AND c.convalidated AND NOT c.condeferrable) = 8
    ELSE
      EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = member AND attname = 'rosterPrimarySeasonId'
        AND NOT attisdropped AND NOT attnotnull AND atttypid = 'text'::regtype)
      AND EXISTS (SELECT 1 FROM indexes WHERE indrelid = season AND usable AND indisunique
        AND idx = to_regclass('public."TeamSeason_id_seasonId_key"')
        AND definition = 'CREATE UNIQUE INDEX "TeamSeason_id_seasonId_key" ON public."TeamSeason" USING btree (id, "seasonId")')
      AND EXISTS (SELECT 1 FROM indexes WHERE indrelid = member AND usable AND indisunique
        AND idx = to_regclass('public."PlayerSquadMember_personId_rosterPrimarySeasonId_key"')
        AND definition = 'CREATE UNIQUE INDEX "PlayerSquadMember_personId_rosterPrimarySeasonId_key" ON public."PlayerSquadMember" USING btree ("personId", "rosterPrimarySeasonId")')
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = member AND confrelid = season
        AND conname = 'PlayerSquadMember_primary_team_season_fkey' AND contype = 'f' AND convalidated
        AND NOT condeferrable
        AND pg_get_constraintdef(oid) = 'FOREIGN KEY ("teamSeasonId", "rosterPrimarySeasonId") REFERENCES "TeamSeason"(id, "seasonId") ON UPDATE RESTRICT ON DELETE CASCADE')
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = member AND contype = 'c'
        AND conname = 'PlayerSquadMember_primary_active_check' AND convalidated
        AND pg_get_constraintdef(oid) = 'CHECK ((("rosterPrimarySeasonId" IS NULL) OR (status = ANY (ARRAY[''ACTIVE''::"PlayerSquadStatus", ''ABSENT''::"PlayerSquadStatus", ''INJURED''::"PlayerSquadStatus"]))))')
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = member AND tgfoid = clear_primary
        AND tgname = 'clear_ended_roster_primary' AND tgenabled IN ('O','A')
        AND pg_get_triggerdef(oid) = 'CREATE TRIGGER clear_ended_roster_primary BEFORE UPDATE OF status ON public."PlayerSquadMember" FOR EACH ROW EXECUTE FUNCTION clear_ended_roster_primary()')
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid = p.prolang
        WHERE p.oid = clear_primary AND l.lanname = 'plpgsql' AND p.prorettype = 'trigger'::regtype
          AND p.pronargs = 0 AND NOT p.prosecdef AND p.provolatile = 'v' AND p.proconfig IS NULL
          AND trim(regexp_replace(p.prosrc, '[[:space:]]+', ' ', 'g')) =
            'BEGIN IF NEW."status" NOT IN (''ACTIVE'', ''ABSENT'', ''INJURED'') THEN NEW."rosterPrimarySeasonId" := NULL; END IF; RETURN NEW; END;')
    END AS markers
  FROM history CROSS JOIN facts
)
SELECT name,
  CASE WHEN NOT history_clean OR NOT dependencies THEN 'REVIEW'
       WHEN attempts = 0 AND objects = 0 THEN 'ABSENT_CHECK_PREREQUISITES'
       WHEN attempts = 1 AND completed = 1 AND markers THEN 'PRESENT_CHECK_DEFINITION'
       ELSE 'REVIEW' END AS finding
FROM state ORDER BY name;
