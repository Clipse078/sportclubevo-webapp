// Strict read-only comparison evidence. Runs only disposable local PostgreSQL.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { disposable } from './offline-db.mjs';
const read = p => readFileSync(new URL(p,import.meta.url),'utf8');
const migrations = [
 ['TenantModuleSender','20261224221000_tenant_module_sender'],
 ['SponsorPrivateDocument','20261225204000_private_sponsor_documents'],
 ['ClubOperation','20261225204500_club_operations'],
 ['DisciplineRevision','20261225210500_discipline_revisions'],
 ['OperationTemplate','20261225211800_operation_templates'],
 ['OrgWebsiteReview','20261225212000_org_website_review'],
 ['DisciplineCategories','20261225212900_discipline_categories'],
];
export const evidenceSql = read('./manual-module-schema-evidence.sql');
export async function moduleSchemaReference() {
  const db=await disposable('CREATE TABLE "Tenant"(id text PRIMARY KEY); CREATE TABLE "Season"(id text PRIMARY KEY); CREATE TABLE "SponsorOrganisation"(id text PRIMARY KEY);',...migrations.map(([,m])=>m));
  try {
    const {rows}=await db.query(evidenceSql);
    return rows.map(r=>{const name=migrations.find(([t])=>t===r.name)[1];return {...r,migration:name,checksum:createHash('sha256').update(read(`../../prisma/migrations/${name}/migration.sql`)).digest('hex')};});
  } finally {await db.close();}
}
function sortKeys(x) {return Array.isArray(x)?x.map(sortKeys):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sortKeys(x[k])])):x;}
export function compareModuleEvidence(reference, actual) {
  return reference.map(r=>{
    const matches=actual.filter(a=>a.name===r.name);
    if(matches.length!==1||!r.definition) return {name:r.name,classification:'REVIEW',differences:['missing/ambiguous evidence']};
    if(matches[0].definition===null)return {name:r.name,classification:'ABSENT',differences:[]};
    const actualDef=typeof matches[0].definition==='string'?JSON.parse(matches[0].definition):matches[0].definition;
    const differences=[...new Set([...Object.keys(r.definition),...Object.keys(actualDef)])].filter(k=>JSON.stringify(sortKeys(r.definition[k]))!==JSON.stringify(sortKeys(actualDef[k])));
    return {name:r.name,classification:differences.length?'REVIEW':'EXACT_DEFINITION',differences};
  });
}
