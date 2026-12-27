// Offline operator plan only. Never connects on import. Do not execute hosted
// without independent environment proof and a separately approved reconciliation.
// Six exact canonical tables are recorded, NOT replayed. Only an absent
// TenantModuleSender can be created (empty, no configuration or enablement).
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { evidenceSql, moduleSchemaReference } from './manual-module-reference.mjs';
const pinned = {
  '20261225204500_club_operations':'132184194559a5ec26d7e91d932c9b75b2ef794969cfa6e534b5ec6e33bb4877',
  '20261225212900_discipline_categories':'a0a4285aada55e2ec865450c8f308b7dd84307f2e7088af7c34c2492db725d1a',
  '20261225210500_discipline_revisions':'04623befbd90535e099cbcf55ad476f92f52d8f53fc79c8b9455ab6419a4e9c3',
  '20261225211800_operation_templates':'08c550419773484634bd6fb4535e0691ee054048399b33a80c5afe0325725acd',
  '20261225212000_org_website_review':'4e7ecebd662b913024f429367cf000907754af15c98f7ccf9b39e5a05f3b6eb9',
  '20261225204000_private_sponsor_documents':'0691d53a80420bdc3b1a1c35d9509824baf0b4604fb366cb5c2302f29fd169a3',
  '20261224221000_tenant_module_sender':'418ead67201cc76131ec06f8cf76c7f957307b12542ec42f56add5b0f056770e',
};
const quote = s => "'" + s.replaceAll("'", "''") + "'";
const ident = s => '"' + s.replaceAll('"', '""') + '"';
const guard = condition => `DO $reconcile$ BEGIN IF (${condition}) IS NOT TRUE THEN RAISE EXCEPTION 'Manual module reconciliation blocked'; END IF; END $reconcile$`;
const identity = `current_database() = 'sce_acceptance' AND current_schema() = 'public'
 AND EXISTS (SELECT 1 FROM public."Tenant" WHERE id='sce-stage-fca' AND key='fc-allschwil-stage' AND status='ACTIVE')
 AND NOT EXISTS (SELECT 1 FROM public."Tenant" WHERE status='ACTIVE' AND (id,key) NOT IN (
 ('sce-stage-fca','fc-allschwil-stage'),('sce-acceptance-tenant-alpha','sce-acceptance-club-alpha'),
 ('sce-acceptance-tenant-beta','sce-acceptance-club-beta'),('sce-acceptance-tenant-attention','sce-acceptance-club-attention')
 ))`;
const clean = `EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)
 AND NOT EXISTS (SELECT 1 FROM public._prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL)`;
const sender = 'TenantModuleSender';
const catalog = evidenceSql.trim().replace(/;$/,'');
export async function manualModuleReconcilePlan() {
  const reference = await moduleSchemaReference();
  if (reference.length !== Object.keys(pinned).length || new Set(reference.map(r=>r.migration)).size !== reference.length ||
     reference.some(r=>!r.definition || pinned[r.migration]!==r.checksum)) throw new Error('Canonical migration drift');
  const senderRef = reference.find(r=>r.name===sender);
  if(!senderRef) throw new Error('Missing sender reference');
  const sql = readFileSync(new URL(`../../prisma/migrations/${senderRef.migration}/migration.sql`,import.meta.url),'utf8');
  if(createHash('sha256').update(sql).digest('hex')!==pinned[senderRef.migration]) throw new Error('Sender checksum mismatch');
  const names=reference.map(r=>quote(r.migration)).join(',');
  const expected = post => reference.map(r=>`(${quote(r.name)},${r.name===sender&&!post?'NULL::jsonb':quote(JSON.stringify(r.definition))+'::jsonb'})`).join(',');
  const sameCatalog = post => `(SELECT count(*)=7 AND bool_and(a.definition IS NOT DISTINCT FROM e.definition) FROM (${catalog}) a JOIN (VALUES ${expected(post)}) e(name,definition) ON e.name=a.name)`;
  // Same owner as both core relations; no explicit table or column ACL,
  // public/extra grants, or current-role default table ACL. This intentionally
  // fails closed for installations with a different permission model. A
  // different role's default ACL cannot be inherited when creating a table.
  // The check does not prove application-level access or runtime role identity.
  const samePrivileges = post => {
    const tables = ['Tenant','_prisma_migrations',...reference.filter(r=>post||r.name!==sender).map(r=>r.name)];
    return `(SELECT count(*)=${tables.length} AND bool_and(c.relowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user) AND c.relacl IS NULL AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)) FROM pg_catalog.pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname IN (${tables.map(quote).join(',')})) AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_default_acl d WHERE d.defaclrole=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user) AND d.defaclobjtype='r' AND (d.defaclnamespace=0 OR d.defaclnamespace='public'::regnamespace))`;
  };
  const ledgerPost = reference.map(r=>`(SELECT count(*)=1 AND bool_and(checksum=${quote(r.checksum)} AND finished_at IS NOT NULL AND rolled_back_at IS NULL AND applied_steps_count=1) FROM public._prisma_migrations WHERE migration_name=${quote(r.migration)})`).join(' AND ');
  const plan = [
    "SET LOCAL lock_timeout = '3s'", "SET LOCAL statement_timeout = '20s'", "SET LOCAL search_path = public, pg_catalog",
    guard(identity),
    'LOCK TABLE public._prisma_migrations IN SHARE ROW EXCLUSIVE MODE',
    'LOCK TABLE public."Tenant" IN SHARE ROW EXCLUSIVE MODE',
    guard(identity+' AND '+clean),
    // No DDL for these existing tables. Locks only during bounded transaction.
    'LOCK TABLE '+reference.filter(r=>r.name!==sender).map(r=>'public.'+ident(r.name)).join(', ')+' IN SHARE ROW EXCLUSIVE MODE',
    guard(`NOT EXISTS (SELECT 1 FROM public._prisma_migrations WHERE migration_name IN (${names})) AND to_regclass('public."TenantModuleSender"') IS NULL AND ${sameCatalog(false)} AND ${samePrivileges(false)}`),
    sql.trim().replace(/;$/,''),
    guard(sameCatalog(true)+' AND '+samePrivileges(true)+' AND NOT EXISTS (SELECT 1 FROM public."TenantModuleSender")'),
    ...reference.map(r=>`INSERT INTO public._prisma_migrations (id,checksum,started_at,finished_at,migration_name,applied_steps_count) VALUES (${quote(randomUUID())},${quote(r.checksum)},transaction_timestamp(),clock_timestamp(),${quote(r.migration)},1)`),
    guard(identity+' AND '+clean+' AND '+sameCatalog(true)+' AND '+samePrivileges(true)+' AND '+ledgerPost+' AND NOT EXISTS (SELECT 1 FROM public."TenantModuleSender")'),
  ];
  return plan;
}
