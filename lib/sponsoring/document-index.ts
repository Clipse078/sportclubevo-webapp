import {clubAuditTime} from "../club-audit-time";
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { currentDocumentGrant, documentAccess } from "./document-access";

// The page can further restrict actions but never grant download access.
// No payload, author, fingerprint or scanner evidence crosses this boundary.
export async function documentIndex(id:string,active:boolean){
  const access = await documentAccess();
  if (!access) return null;
  const [schema] = await prisma.$queryRaw<{ready:boolean;zone:string|null}[]>`SELECT
    (SELECT timezone FROM "Tenant" WHERE id=${access.tenant.id}) AS zone,
    to_regclass('public."SponsorPrivateDocument"') IS NOT NULL AS ready`;
  if (!schema?.ready) return await currentDocumentGrant(access.tenant.id,access.userId)?{ready:false as const}:null;
  const rows = await prisma.$queryRaw<{id:string;title:string;category:string;bytes:number;created:Date;scan:string;verified:boolean;archived:Date|null}[]>
    `SELECT d.id,d.title,d.category,octet_length(d.payload) AS bytes,d.created,d.scan,d.archived,
      (d.scan='CLEAN' AND d."scannedDigest"=d.digest AND d.archived IS NULL AND s.status='ACTIVE' AND octet_length(d.payload) BETWEEN 8 AND 3145728) AS verified
      FROM "SponsorPrivateDocument" d JOIN "SponsorOrganisation" s ON s.id=d.sponsor AND s."tenantId"=d.tenant
      WHERE d.tenant=${access.tenant.id} AND d.sponsor=${id} ORDER BY d.created DESC,d.id`;
  // A navigation check can be cached for the request. Recheck the underlying
  // tenant grant after reading the document list before returning any titles.
  if(!await currentDocumentGrant(access.tenant.id,access.userId))return null;
  const clock=clubAuditTime(schema.zone,true);
  const entries=rows.map(row=>({
    id:row.id,title:row.title,category:row.category,sizeKb:Math.ceil(row.bytes/1024),
    date:clock.format(row.created),
    state:row.archived?"archived" as const:active&&row.scan==="CLEAN"&&row.verified===true?"ready" as const:
      active&&row.scan==="PENDING"&&row.bytes>=8&&row.bytes<=3145728?"pending" as const:"blocked" as const
  }));
  return {ready:true as const,entries};
}
