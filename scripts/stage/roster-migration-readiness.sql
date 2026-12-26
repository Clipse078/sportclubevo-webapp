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
      SELECT 1 FROM public."Tenant" WHERE id <> 'sce-stage-fca' AND status = 'ACTIVE'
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
  SELECT indexrelid::regclass AS idx, indrelid, indisvalid AND indisready AS usable, indisunique
  FROM pg_catalog.pg_index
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
      (SELECT count(*) FROM pg_catalog.pg_attribute WHERE attrelid = draft AND NOT attisdropped
        AND attnotnull AND attname IN ('tenantId','ownerId','fromSeasonId','toSeasonId','proposals','revision','updatedAt')) = 7
      AND (SELECT count(*) FROM indexes WHERE indrelid = draft AND usable AND idx IN
        (to_regclass('public."RosterPlanDraft_pkey"'),to_regclass('public."RosterPlanDraft_ownerId_idx"'),
         to_regclass('public."RosterPlanDraft_fromSeasonId_idx"'),to_regclass('public."RosterPlanDraft_toSeasonId_idx"'))) = 4
      AND (SELECT count(*) FROM pg_catalog.pg_constraint WHERE conrelid = draft AND convalidated
        AND conname IN ('RosterPlanDraft_pkey','RosterPlanDraft_distinct_seasons','RosterPlanDraft_positive_revision',
          'RosterPlanDraft_proposals_array','RosterPlanDraft_tenantId_fkey','RosterPlanDraft_ownerId_fkey',
          'RosterPlanDraft_fromSeasonId_fkey','RosterPlanDraft_toSeasonId_fkey')) = 8
    ELSE
      EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = member AND attname = 'rosterPrimarySeasonId'
        AND NOT attisdropped AND NOT attnotnull AND atttypid = 'text'::regtype)
      AND EXISTS (SELECT 1 FROM indexes WHERE indrelid = season AND usable AND indisunique
        AND idx = to_regclass('public."TeamSeason_id_seasonId_key"'))
      AND EXISTS (SELECT 1 FROM indexes WHERE indrelid = member AND usable AND indisunique
        AND idx = to_regclass('public."PlayerSquadMember_personId_rosterPrimarySeasonId_key"'))
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = member AND confrelid = season
        AND conname = 'PlayerSquadMember_primary_team_season_fkey' AND contype = 'f' AND convalidated)
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conrelid = member AND contype = 'c'
        AND conname = 'PlayerSquadMember_primary_active_check' AND convalidated)
      AND EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = member AND tgfoid = clear_primary
        AND tgname = 'clear_ended_roster_primary' AND tgenabled IN ('O','A'))
    END AS markers
  FROM history CROSS JOIN facts
)
SELECT name,
  CASE WHEN NOT history_clean OR NOT dependencies THEN 'REVIEW'
       WHEN attempts = 0 AND objects = 0 THEN 'ABSENT_CHECK_PREREQUISITES'
       WHEN attempts = 1 AND completed = 1 AND markers THEN 'PRESENT_CHECK_DEFINITION'
       ELSE 'REVIEW' END AS finding
FROM state ORDER BY name;
