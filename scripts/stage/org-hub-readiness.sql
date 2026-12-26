-- Run only after independently checking the isolated STAGE route and database.
-- One aggregate row for the synthetic tenant only. Zero rows, a SQL error or
-- a false check requires investigation. Never automatically replay fixtures.
-- This does not prove domain routing, runtime grants or scanner availability.
WITH club AS MATERIALIZED (
  SELECT id FROM "Tenant"
  WHERE current_database()='sce_acceptance' AND id='sce-stage-fca'
    AND key='fc-allschwil-stage' AND status='ACTIVE'
), administrators AS (
  SELECT DISTINCT u.id FROM club
  JOIN "TenantMembership" m ON m."tenantId"=club.id AND m."isActive"
  JOIN "User" u ON u.id=m."userId" AND u."isActive"
  JOIN "UserRole" a ON a."userId"=u.id AND a."tenantId"=club.id
  JOIN "Role" r ON r.id=a."roleId" AND r."tenantId"=club.id
  JOIN "RolePermission" rp ON rp."roleId"=r.id
  JOIN "Permission" p ON p.id=rp."permissionId"
  WHERE r.scope='TENANT' AND NOT r."isArchived" AND NOT r."isTemplate"
    AND a."orgUnitId" IS NULL AND a."scopeMode" IS NULL
    AND p.scope='TENANT' AND p.key='users.manage_memberships'
    AND NOT EXISTS (
      SELECT 1 FROM "UserPermissionOverride" denied
      WHERE denied."tenantId"=club.id AND denied."userId"=u.id
        AND denied."permissionId"=p.id AND denied.effect='DENY' AND p."grantableByAdmin"
    )
), sample_revisions AS (
  SELECT r.id, r.revision, r.actor, r.body FROM club
  JOIN "DisciplineRevision" r ON r.tenant=club.id
  WHERE r.id::text ~ '^82b901ae-ef97-423e-ab41-f59646ab13a[0-8]$'
), base AS (
  SELECT id,actor FROM sample_revisions WHERE revision=1
), latest AS (
  SELECT DISTINCT ON (id) id,body FROM sample_revisions ORDER BY id,revision DESC
), samples AS (
  SELECT DISTINCT ON (kind,o.id) kind,o.id,revision,body FROM club
  JOIN "ClubOperation" o ON o.tenant=club.id
  WHERE (kind='stock' AND o.id ~ '^demo-inv-0[1-9]$')
     OR (kind='request' AND o.id ~ '^demo-request-0[1-3]$')
  ORDER BY kind,o.id,revision DESC
)
SELECT
  (SELECT count(*)=9 AND count(DISTINCT actor)=1 AND bool_and(actor IN (SELECT id FROM administrators))
     FROM base) AS initial_case_owner_active,
  (SELECT count(*)=9 AND count(*) FILTER (WHERE l.body @> '{"sample":true}'::jsonb
      AND l.body->>'creator'=b.actor AND l.body->>'owner'=b.actor
      AND l.body->'readers'=jsonb_build_array(b.actor))=9
    FROM latest l JOIN base b ON b.id=l.id) AS original_case_scope,
  (SELECT count(*)>=2 FROM administrators) AS second_admin_candidate,
  (SELECT count(*)=9 FROM samples WHERE kind='stock' AND body @> '{"sample":true,"archived":false}'::jsonb) AS stock_ready,
  (SELECT count(*)=3 FROM samples WHERE kind='request' AND revision=1 AND body @> '{"sample":true,"state":"draft"}'::jsonb
    AND NOT (body @> '{"sheet":{"acknowledged":true}}'::jsonb)) AS drafts_untouched,
  (SELECT count(*)=3 FROM "OperationTemplate" WHERE tenant=club.id AND version=1
    AND id::text ~ '^d2d0e3b4-61ea-4d23-8716-fe4da7f0253[0-2]$') AS templates_present,
  to_regclass('public."OrgWebsiteReview"') IS NOT NULL AND
  to_regclass('public."DisciplineCategories"') IS NOT NULL AND
  to_regclass('public."SponsorPrivateDocument"') IS NOT NULL AS supporting_tables_present
FROM club;
