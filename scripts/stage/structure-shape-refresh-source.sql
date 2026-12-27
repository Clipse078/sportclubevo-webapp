-- Approved nonconfidential aggregate shape only. NO names, identifiers,
-- addresses, rule JSON, contacts, financial values, contracts or messages.
-- Operator independently verifies exact live project/branch/DB and read-only txn.
WITH tenant AS (
  SELECT id FROM public."Tenant"
  WHERE key='fc-allschwil' AND status='ACTIVE' AND current_database()='neondb'
), verified AS (
  SELECT min(id) AS id FROM tenant HAVING count(*)=1
)
SELECT jsonb_build_object(
  'sponsorOrganisations',(SELECT count(*) FROM public."SponsorOrganisation" WHERE "tenantId" IN (SELECT id FROM verified)),
  'targetGroups',(SELECT count(*) FROM public."TargetGroup" WHERE "tenantId" IN (SELECT id FROM verified))
) AS snapshot
WHERE EXISTS (SELECT 1 FROM verified);
