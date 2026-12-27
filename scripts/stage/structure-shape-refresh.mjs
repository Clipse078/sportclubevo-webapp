// Offline, nonconnecting operator-plan generator. This is NOT a source data
// clone. It builds visibly fictional sponsor headers and structural audience
// definitions from count-only approved source shape and existing STAGE units.
// Do not apply to hosted databases without a separately reviewed operator action.
// It never creates a recipient, grant, contract, consent, message, transaction,
// website selection, delivery configuration, or a financial entry.
const tenant = "sce-stage-fca";
const prefix = "sce-refresh-shape-v1-";
const guard = (condition) =>
  `DO $shape$ BEGIN IF (${condition}) IS NOT TRUE THEN RAISE EXCEPTION 'STAGE structure shape refresh blocked'; END IF; END $shape$`;
const identity = `current_database()='sce_acceptance' AND current_schema()='public'
 AND EXISTS (SELECT 1 FROM public."Tenant" WHERE id='${tenant}' AND key='fc-allschwil-stage' AND status='ACTIVE')
 AND NOT EXISTS (SELECT 1 FROM public."Tenant" WHERE status='ACTIVE' AND (id,key) NOT IN (
 ('sce-stage-fca','fc-allschwil-stage'),('sce-acceptance-tenant-alpha','sce-acceptance-club-alpha'),
 ('sce-acceptance-tenant-beta','sce-acceptance-club-beta'),('sce-acceptance-tenant-attention','sce-acceptance-club-attention')
 ))`;
const activeUnit = `"tenantId"='${tenant}' AND status='ACTIVE' AND "archivedAt" IS NULL`;
const count = table => `(SELECT count(*)::int FROM public."${table}" WHERE "tenantId"='${tenant}')`;
const missing = (table, target) => `greatest(0,${target}-${count(table)})`;
const available = (table, target) => `(${missing(table,target)}=0 OR NOT EXISTS (
 SELECT 1 FROM public."${table}" WHERE id LIKE '${prefix}%'
 ))`;
const exactKeys = v => v && typeof v === "object" && !Array.isArray(v) &&
  Object.keys(v).sort().join(",")==="sponsorOrganisations,targetGroups";

export function structureShapeRefreshPlan(snapshot) {
  if (!exactKeys(snapshot) ||
      !Number.isSafeInteger(snapshot.sponsorOrganisations) ||
      !Number.isSafeInteger(snapshot.targetGroups) ||
      snapshot.sponsorOrganisations<0 || snapshot.sponsorOrganisations>200 ||
      snapshot.targetGroups<0 || snapshot.targetGroups>30) {
    throw new Error("Invalid count-only structure snapshot");
  }
  const sponsors=snapshot.sponsorOrganisations, groups=snapshot.targetGroups;
  return [
    "SET LOCAL lock_timeout='3s'",
    "SET LOCAL statement_timeout='15s'",
    "SET LOCAL search_path=public,pg_catalog",
    guard(identity),
    'LOCK TABLE public."Tenant",public."SponsorOrganisation",public."TargetGroup",public."OrgUnit" IN SHARE ROW EXCLUSIVE MODE',
    guard(identity),
    // If a prior namespaced seed exists but target counts changed, refuse to
    // extend/overwrite it. Same count target is an idempotent no-op.
    guard(available("SponsorOrganisation",sponsors)+" AND "+available("TargetGroup",groups)+
      ` AND ${missing("TargetGroup",groups)} <= (SELECT count(*) FROM public."OrgUnit" WHERE ${activeUnit})`),
    `INSERT INTO public."SponsorOrganisation" (id,"tenantId",name,status,"websiteVisible","infoboardVisible","updatedAt")
      SELECT '${prefix}sponsor-'||lpad(n::text,3,'0'),'${tenant}','STAGE · Partner '||lpad(n::text,3,'0'),
      'ACTIVE'::"SponsorOrganisationStatus",false,false,clock_timestamp()
      FROM generate_series(1,${missing("SponsorOrganisation",sponsors)}) n`,
    `WITH selected AS (
      SELECT id,row_number() OVER (ORDER BY "sortOrder",id)::int AS n
      FROM public."OrgUnit" WHERE ${activeUnit}
    )
    INSERT INTO public."TargetGroup" (id,"tenantId",key,name,description,status,"ruleJson","updatedAt")
      SELECT '${prefix}group-'||lpad(n::text,3,'0'),'${tenant}',
      '${prefix}group-'||lpad(n::text,3,'0'),'STAGE · Zielgruppe '||lpad(n::text,3,'0'),
      'Fiktive Vorschau anhand einer bestehenden STAGE-Organisationseinheit. Keine Versandfreigabe.',
      'ACTIVE'::"OrgUnitStatus",
      jsonb_build_object('schemaVersion',2,
       'audience',jsonb_build_object('composition','UNION','components',
         jsonb_build_array(jsonb_build_object('structural',jsonb_build_object('orgUnitIds',jsonb_build_array(id))))),
       'resolverClause',jsonb_build_object('type','orgUnitIds','value',jsonb_build_array(id)),
       'structuralExclusion',NULL),
      clock_timestamp()
      FROM selected WHERE n<=${missing("TargetGroup",groups)}`,
    guard(identity + ` AND ${count("SponsorOrganisation")}>=${sponsors} AND ${count("TargetGroup")}>=${groups}`),
    // Count-only receipt; source-shaped header volume does not imply source identity.
    `SELECT ${count("SponsorOrganisation")} AS "sponsorOrganisations",
      ${count("TargetGroup")} AS "targetGroups",
      (SELECT count(*)::int FROM public."SponsorOrganisation" WHERE "tenantId"='${tenant}' AND id LIKE '${prefix}sponsor-%') AS "fictionalSponsors",
      (SELECT count(*)::int FROM public."TargetGroup" WHERE "tenantId"='${tenant}' AND id LIKE '${prefix}group-%') AS "fictionalGroups"`,
  ];
}
