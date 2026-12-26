// Run with Node 24. Prints SQL for review, never connects or changes a database.
import { revise } from "../../lib/discipline/workflow.ts";
const scenarios = [
  ["Material","Beschädigter Geräteschrank","Nach dem Training schliesst die Tür nicht mehr.","Schloss kontrollieren", -2],
  ["Fairplay","Unstimmigkeit am Spielfeldrand","Zwei Gruppen haben unterschiedliche Absprachen zur Zuschauerzone gemeldet.","Zonenplan besprechen", 3],
  ["Organisation","Doppelte Hallenbelegung","Zwei Testgruppen erhielten dieselbe Zeit."],
  ["Sicherheit","Nasser Halleneingang","Das Personal meldete Rutschgefahr im Eingangsbereich.","Bodenbelag prüfen", -1, "closed"],
  ["Verhalten","Vertrauliche Rückfrage","Bitte um ein vertrauliches Gespräch zur Trainingsatmosphäre.","Termin abstimmen", 1],
  ["Fairplay","Klärung der Wechselregel","Die Testgruppen verwendeten verschiedene Regeln.","Regeln vergleichen", -3, "reopen"],
  ["Material","Fehlende Markierwesten","Beim Zählen nach der Rückgabe fehlten zwei Westen.","Lagerbestand abgleichen", -4, "archive"],
  ["Sicherheit","Beleuchtung am Trainingsplatz","Eine Leuchte flackert im Übungsbetrieb.","Wartungstermin klären", 0],
  ["Organisation","Zugang zum Materialraum","Die Schlüsselübergabe wurde noch nicht bestätigt."]
];
const day = offset => new Date(Date.UTC(2026,11,25+offset)).toISOString().slice(0,10);
const quote = value => "'"+value.replaceAll("'","''")+"'";
const rows = [];
for (const [i,[category,title,facts,measure,offset,status]] of scenarios.entries()) {
  let body = null, revision = 0;
  const id = "82b901ae-ef97-423e-ab41-f59646ab13a"+i;
  function step(action, payload={}) {
    const form = new FormData();
    Object.entries({ action,...payload }).forEach(([k,v])=>form.set(k,v));
    const change = revise(body,form,"DEMO_ADMIN",["DEMO_ADMIN"],day(0));
    body = {...change.body, sample:true};
    rows.push("("+[quote(id), ++revision,quote(JSON.stringify(body)),quote(change.label),quote(change.detail)].join(",")+")");
  }
  step("create",{category,title,facts,occurred:day(-12+i)});
  if (measure) {
    step("add",{measure,deadline:day(offset)});
    step("note",{reason:"Fiktive Übung · Rückmeldung zum weiteren Vorgehen erfasst."});
  }
  if (status) {
    step("complete",{index:"0"});
    step("close",{reason:"Prüfung der Testmeldung abgeschlossen."});
    if (status==="archive") step("archive");
    if (status==="reopen") step("reopen",{reason:"Neue Rückfrage zum Regelblatt.",due:day(2)});
  }
}
console.log(`DO $seed$
DECLARE admin_id text;
BEGIN
  IF current_database() <> 'sce_acceptance' OR NOT EXISTS (
    SELECT 1 FROM "Tenant" WHERE id='sce-stage-fca' AND key='fc-allschwil-stage' AND status='ACTIVE'
  ) THEN RAISE EXCEPTION 'STAGE only'; END IF;
  SELECT DISTINCT u.id INTO STRICT admin_id
  FROM "User" u JOIN "TenantMembership" m ON m."userId"=u.id
  JOIN "UserRole" a ON a."userId"=u.id AND a."tenantId"=m."tenantId"
  JOIN "Role" r ON r.id=a."roleId" AND r."tenantId"=m."tenantId"
  JOIN "RolePermission" rp ON rp."roleId"=r.id
  JOIN "Permission" p ON p.id=rp."permissionId"
  WHERE u."isActive" AND m."isActive" AND m."tenantId"='sce-stage-fca'
    AND r.scope='TENANT' AND NOT r."isArchived" AND NOT r."isTemplate"
    AND a."orgUnitId" IS NULL AND a."scopeMode" IS NULL
    AND p.scope='TENANT' AND p.key='users.manage_memberships'
    AND NOT EXISTS (
      SELECT 1 FROM "UserPermissionOverride" denied
      WHERE denied."tenantId"=m."tenantId" AND denied."userId"=u.id
        AND denied."permissionId"=p.id AND denied.effect='DENY' AND p."grantableByAdmin"
    );
  INSERT INTO "DisciplineRevision"(tenant,id,revision,body,actor,action,detail,changed)
    SELECT 'sce-stage-fca',v.id::uuid,v.rev,
      jsonb_set(jsonb_set(jsonb_set(v.payload::jsonb,'{creator}',to_jsonb(admin_id)),
      '{owner}',to_jsonb(admin_id)),'{readers}',jsonb_build_array(admin_id)),admin_id,v.label,v.detail,
      '2026-12-25 14:00:00+01'::timestamptz + v.rev * interval '5 minutes'
    FROM (VALUES ${rows.join(",\n")}) v(id,rev,payload,label,detail)
    WHERE NOT EXISTS (SELECT 1 FROM "DisciplineRevision" d WHERE d.tenant='sce-stage-fca' AND d.id=v.id::uuid)
    ON CONFLICT DO NOTHING;
END $seed$;`);
