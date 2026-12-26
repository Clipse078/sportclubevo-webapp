-- Run only after independently checking the isolated STAGE route and database.
-- One aggregate row for the synthetic tenant only. Zero rows, a SQL error or
-- a false check requires investigation. Never automatically replay fixtures.
-- This does not prove domain routing, runtime grants or scanner availability.
-- Check initial conditions before manual exercises. Additional readers, edits
-- and later template versions can legitimately change the results afterwards.
-- The role hints below count explicit tenant roles only. Never provision a
-- reviewer, alter case access or relax approval rules to make a hint pass.
WITH club AS MATERIALIZED (
  SELECT id,key FROM "Tenant"
  WHERE current_database()='sce_acceptance' AND id='sce-stage-fca'
    AND key='fc-allschwil-stage' AND status='ACTIVE'
), grants AS MATERIALIZED (
  SELECT DISTINCT u.id,p.key,
    (r."canAccessVereinsleitung" OR r.key='club_admin__'||club.key) AS workspace
  FROM club
  JOIN "TenantMembership" m ON m."tenantId"=club.id AND m."isActive"
  JOIN "User" u ON u.id=m."userId" AND u."isActive"
  JOIN "UserRole" a ON a."userId"=u.id AND a."tenantId"=club.id
  JOIN "Role" r ON r.id=a."roleId" AND r."tenantId"=club.id
  JOIN "RolePermission" rp ON rp."roleId"=r.id
  JOIN "Permission" p ON p.id=rp."permissionId"
  WHERE r.scope='TENANT' AND NOT r."isArchived" AND NOT r."isTemplate"
    AND a."orgUnitId" IS NULL AND a."scopeMode" IS NULL
    AND p.scope='TENANT' AND p.key IN (
      'users.manage_memberships','targets.manage','meetings.manage','sponsoring.manage',
      'teams.view','org.manage','website.manage','org.view','people.view',
      'communication.zielgruppen.view','communication.club.view','communication.club.send'
    )
    AND NOT EXISTS (
      SELECT 1 FROM "UserPermissionOverride" denied
      WHERE denied."tenantId"=club.id AND denied."userId"=u.id
        AND denied."permissionId"=p.id AND denied.effect='DENY' AND p."grantableByAdmin"
    )
), administrators AS (
  SELECT DISTINCT id FROM grants WHERE key='users.manage_memberships'
), website_reviewers AS (
  SELECT id FROM grants WHERE key IN ('org.manage','teams.view','website.manage')
  GROUP BY id HAVING count(DISTINCT key)=3
), sample_revisions AS (
  SELECT r.id, r.revision, r.actor, r.body, r.changed FROM club
  JOIN "DisciplineRevision" r ON r.tenant=club.id
  WHERE r.id::text ~ '^82b901ae-ef97-423e-ab41-f59646ab13a[0-8]$'
), base AS (
  SELECT id,actor FROM sample_revisions WHERE revision=1
), owner_grants AS (
  SELECT * FROM grants WHERE id IN (
    SELECT min(actor) FROM base HAVING count(*)=9 AND count(DISTINCT actor)=1
  )
), timeline AS (
  SELECT r.*,row_number() OVER history AS expected,
    lag(r.changed) OVER history AS previous_time,
    lag(r.body->>'state') OVER history AS previous_state
  FROM sample_revisions r
  WINDOW history AS (PARTITION BY r.id ORDER BY r.revision)
), latest AS (
  SELECT DISTINCT ON (id) id,body FROM sample_revisions ORDER BY id,revision DESC
), samples AS (
  SELECT DISTINCT ON (kind,o.id) kind,o.id,revision,body,actor FROM club
  JOIN "ClubOperation" o ON o.tenant=club.id
  WHERE (kind='stock' AND o.id ~ '^demo-inv-0[1-9]$')
     OR (kind='request' AND o.id ~ '^demo-request-0[1-3]$')
  ORDER BY kind,o.id,revision DESC
), stock AS (
  SELECT *,
    CASE WHEN body#>>'{stock,total}' ~ '^[0-9]{1,6}$' THEN (body#>>'{stock,total}')::int END AS total,
    CASE WHEN body#>>'{stock,repair}' ~ '^[0-9]{1,6}$' THEN (body#>>'{stock,repair}')::int END AS repair,
    CASE WHEN body->>'minimum' ~ '^[0-9]{1,6}$' THEN (body->>'minimum')::int END AS minimum
  FROM samples WHERE kind='stock'
)
SELECT
  (SELECT count(*)=9 AND count(DISTINCT actor)=1 AND bool_and(actor IN (SELECT id FROM administrators))
     FROM base) AS initial_case_owner_active,
  (SELECT count(*)=9 AND count(*) FILTER (WHERE l.body @> '{"sample":true}'::jsonb
      AND l.body->>'creator'=b.actor AND l.body->>'owner'=b.actor
      AND l.body->'readers'=jsonb_build_array(b.actor))=9
    FROM latest l JOIN base b ON b.id=l.id) AS original_case_scope,
  (SELECT count(*)>=2 FROM administrators) AS second_admin_candidate,
  (SELECT count(*)=31 AND count(DISTINCT id)=9 AND bool_and((
      revision=expected AND changed IS NOT NULL AND (revision=1 OR changed>=previous_time)
      AND r.actor=b.actor AND r.body @> '{"sample":true}'::jsonb
      AND r.body->>'owner'=b.actor AND r.body->>'creator'=b.actor
      AND r.body->'readers'=jsonb_build_array(b.actor)
    ) IS TRUE)
    FROM timeline r JOIN base b USING (id)) AS initial_history_intact,
  (SELECT count(*) FILTER (WHERE body->>'state' IN ('new','active'))=7
      AND count(*) FILTER (WHERE body->>'state'='closed')=1
      AND count(*) FILTER (WHERE body->>'state'='archived')=1 FROM latest)
    AND EXISTS (SELECT 1 FROM timeline WHERE previous_state='closed' AND body->>'state'='active')
    AS initial_lifecycle_mix,
  (SELECT count(*) FILTER (WHERE key='users.manage_memberships')>0
      AND count(*) FILTER (WHERE key IN ('targets.manage','meetings.manage'))>0
      AND count(*) FILTER (WHERE workspace)>0 FROM owner_grants) AS stock_role_candidate,
  EXISTS (SELECT 1 FROM owner_grants WHERE key='sponsoring.manage') AS document_role_candidate,
  EXISTS (SELECT 1 FROM website_reviewers JOIN owner_grants USING (id)) AS website_role_candidate,
  (SELECT count(*)>=2 FROM website_reviewers) AS second_website_candidate,
  (SELECT count(DISTINCT key)=6 FROM owner_grants WHERE key IN (
    'org.view','teams.view','people.view','communication.zielgruppen.view',
    'communication.club.view','communication.club.send'
  )) AS audience_role_candidate,
  (SELECT count(*)=9 FROM stock WHERE body @> '{"sample":true,"archived":false}'::jsonb) AS stock_ready,
  (SELECT count(*)=9 AND bool_and((
      revision=1 AND actor IN (SELECT actor FROM base)
      AND jsonb_typeof(body#>'{stock,total}')='number'
      AND jsonb_typeof(body#>'{stock,repair}')='number'
      AND jsonb_typeof(body->'minimum')='number'
      AND body#>'{stock,loans}'='{}'::jsonb AND total>=repair AND minimum IS NOT NULL
    ) IS TRUE) AND sum(total)=124 AND sum(repair)=3
    AND count(*) FILTER (WHERE total-repair<=minimum)=2 FROM stock) AS initial_stock_balance,
  (SELECT count(*)=3 FROM samples WHERE kind='request' AND revision=1 AND body @> '{"sample":true,"state":"draft","reviewer":""}'::jsonb
    AND actor=body->>'owner' AND actor IN (SELECT actor FROM base)
    AND jsonb_typeof(body#>'{sheet,answers}')='array'
    AND NOT (body->'sheet' ?| ARRAY['acknowledged','signature'])) AS drafts_untouched,
  (SELECT count(DISTINCT t.id)=3 FROM samples s JOIN "OperationTemplate" t
     ON t.tenant=club.id AND t.id::text=s.body#>>'{sheet,template,id}'
     AND t.version=1 AND s.body#>'{sheet,template,version}'='1'::jsonb
     AND t.definition=s.body#>'{sheet,template,definition}'
   WHERE s.kind='request' AND s.body->>'owner' IN (SELECT actor FROM base)
     AND t.id::text ~ '^d2d0e3b4-61ea-4d23-8716-fe4da7f0253[0-2]$')
     AS initial_drafts_bound,
  (SELECT count(*)=3 FROM "OperationTemplate" WHERE tenant=club.id AND version=1
    AND id::text ~ '^d2d0e3b4-61ea-4d23-8716-fe4da7f0253[0-2]$') AS templates_present,
  to_regclass('public."OrgWebsiteReview"') IS NOT NULL AND
  to_regclass('public."DisciplineCategories"') IS NOT NULL AND
  to_regclass('public."SponsorPrivateDocument"') IS NOT NULL AS supporting_tables_present
FROM club;
