-- Disposable PostgreSQL rehearsal only. Not a deployment migration.
-- Derive account and club from the membership. Do not duplicate either ID.
CREATE TABLE "TemporaryMemberGrant" (
  "id" text PRIMARY KEY,
  "membershipId" text NOT NULL REFERENCES "TenantMembership" ("id") ON DELETE CASCADE,
  "membershipRevision" timestamp(3) NOT NULL,
  "permissionId" text NOT NULL REFERENCES "Permission" ("id") ON DELETE CASCADE,
  "issuedAt" timestamptz NOT NULL DEFAULT statement_timestamp(),
  "expiresAt" timestamptz NOT NULL,
  "revokedAt" timestamptz,
  CHECK (isfinite("issuedAt") AND isfinite("expiresAt") AND "expiresAt" > "issuedAt"),
  CHECK ("revokedAt" IS NULL OR isfinite("revokedAt"))
);
CREATE INDEX "TemporaryMemberGrant_active" ON "TemporaryMemberGrant" ("membershipId", "expiresAt")
  WHERE "revokedAt" IS NULL;

-- Candidate rows only. The resolver must still apply explicit denials and
-- scope checks and use a server-owned allowlist of ordinary tenant keys.
CREATE VIEW "CurrentTemporaryMemberGrant" AS
SELECT m."tenantId", m."userId", m.id AS "membershipId", p.key, g."expiresAt"
FROM "TemporaryMemberGrant" g
JOIN "TenantMembership" m ON m.id = g."membershipId" AND m."updatedAt" = g."membershipRevision"
JOIN "Tenant" t ON t.id = m."tenantId" AND t.status = 'ACTIVE'
JOIN "User" u ON u.id = m."userId" AND u."isActive"
JOIN "Permission" p ON p.id = g."permissionId" AND p.scope = 'TENANT' AND p."grantableByAdmin"
WHERE p.key IN ('teams.view', 'trainings.view', 'events.view', 'tasks.view',
  'meetings.view', 'targets.view', 'seasons.view', 'competitions.view',
  'facilities.view', 'planning.allocations.view', 'initiatives.view')
  AND m."isActive" AND g."revokedAt" IS NULL
  AND g."issuedAt" <= statement_timestamp() AND g."expiresAt" > statement_timestamp()
  AND NOT EXISTS (
    SELECT 1 FROM "UserPermissionOverride" o
    WHERE o."tenantId" = m."tenantId" AND o."userId" = m."userId"
      AND o."permissionId" = p.id AND o.effect = 'DENY'
  );

-- Internal persistence primitive only. The issuing service must authenticate
-- the actor, validate delegation, and pass its own tenant and membership IDs.
CREATE TABLE "TemporaryGrantRevocationAudit" (
  "grantId" text PRIMARY KEY,
  "actorId" text NOT NULL REFERENCES "User" ("id"),
  "tenantId" text NOT NULL,
  "membershipId" text NOT NULL,
  "revokedAt" timestamptz NOT NULL
);

CREATE FUNCTION pg_temp.revoke_temporary_read(
  actor_id text, club_id text, member_id text, grant_id text
) RETURNS boolean LANGUAGE sql AS $$
  WITH changed AS (
    UPDATE "TemporaryMemberGrant" g SET "revokedAt" = statement_timestamp()
    FROM "TenantMembership" m
    WHERE g.id = grant_id AND g."membershipId" = member_id AND m.id = member_id
      AND m."tenantId" = club_id AND g."membershipRevision" = m."updatedAt"
      AND g."revokedAt" IS NULL AND g."expiresAt" > statement_timestamp()
    RETURNING g.id, g."membershipId", g."revokedAt"
  ), logged AS (
    INSERT INTO "TemporaryGrantRevocationAudit" ("grantId","actorId","tenantId","membershipId","revokedAt")
    SELECT id, actor_id, club_id, "membershipId", "revokedAt" FROM changed
    RETURNING "grantId"
  ) SELECT EXISTS(SELECT 1 FROM logged);
$$;
