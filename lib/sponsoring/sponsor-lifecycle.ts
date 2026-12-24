import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { isMissingSponsorVisibilityColumn } from "./sponsor-channel-schema";

type Actor={tenantId:string;organisationId:string;actorUserId:string};
type Status="ACTIVE"|"INACTIVE";
export class SponsorLifecycleError extends Error {
 constructor(message:string,public readonly status:400|409|503=409){super(message);}
}

/** Lock the tenant-owned organisation before changing its state. */
export async function setSponsorArchiveStatus(input:Actor & {status:Status;expectedStatus:Status}){
 const {tenantId,organisationId,actorUserId,status,expectedStatus}=input;
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "SponsorOrganisation" WHERE "tenantId"=${tenantId} AND id=${organisationId} FOR UPDATE`;
  const row=await tx.sponsorOrganisation.findFirst({where:{tenantId,id:organisationId},select:{id:true,status:true}});
  if(!row)return null;
  if(row.status!==expectedStatus)throw new SponsorLifecycleError("Status wurde inzwischen geändert. Bitte neu laden.");
  if(row.status===status)return {id:row.id};
  await tx.sponsorOrganisation.update({where:{tenantId,id:organisationId},data:{status},select:{id:true}});
  await writeAuditRecord(tx,{tenantId,actorUserId,moduleKey:"sponsoring",entityType:"SponsorOrganisation",entityId:organisationId,action:status==="INACTIVE"?"sponsor.archived":"sponsor.restored",beforeJson:{status:row.status},afterJson:{status}});
  return {id:row.id};
 });
}

/** Admin-only caller must provide the exact current name. No cascade or unlink
 * of existing records is allowed. Existing financial and communication history
 * is retained; use the reversible archive for sponsors with dependencies. */
export async function permanentlyDeleteSponsor(input:Actor & {confirmation:string}){
 const {tenantId,organisationId,actorUserId,confirmation}=input;
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "SponsorOrganisation" WHERE "tenantId"=${tenantId} AND id=${organisationId} FOR UPDATE`;
  const row=await tx.sponsorOrganisation.findFirst({where:{tenantId,id:organisationId},select:{id:true,name:true,status:true}});
  if(!row)return null;
  if(row.status!=="INACTIVE")throw new SponsorLifecycleError("Sponsor zuerst archivieren.");
  if(confirmation!==row.name)throw new SponsorLifecycleError("Der eingegebene Name stimmt nicht überein.",400);
  const key="sponsor:"+organisationId;
  // Indexed FK relations and polymorphic/history references. A blocked operation
  // never touches any dependent record, including contact preferences.
  const [contacts,contracts,engagements,invoices,parties,threads,links,communications]=await Promise.all([
   tx.sponsorContact.findFirst({where:{sponsorOrganisationId:organisationId},select:{id:true}}),
   tx.sponsorContract.findFirst({where:{sponsorOrganisationId:organisationId},select:{id:true}}),
   tx.sponsorEngagement.findFirst({where:{sponsorId:organisationId},select:{id:true}}),
   tx.clubInvoice.findFirst({where:{tenantId,target:key},select:{id:true}}),
   tx.clubFinanceParty.findFirst({where:{tenantId,OR:[{source:key},{identity:key}]},select:{id:true}}),
   tx.communicationThread.findFirst({where:{tenantId,targetType:"SPONSOR_ORGANISATION",targetId:organisationId},select:{id:true}}),
   tx.communicationCenterContextLink.findFirst({where:{tenantId,contextKind:"SPONSOR_ORGANISATION",contextId:organisationId},select:{id:true}}),
   tx.$queryRaw<{linked:boolean}[]>`
    SELECT EXISTS(
     SELECT 1 FROM "PlatformCommunication" WHERE "tenantId"=${tenantId} AND (
       "contextRef" @> jsonb_build_object('kind','SPONSOR','sponsorId',${organisationId}::text)
       OR "audienceSpecJson" @> jsonb_build_object('components',jsonb_build_array(jsonb_build_object('sponsor',jsonb_build_object('sponsorOrganisationIds',jsonb_build_array(${organisationId}::text)))))
     )
     UNION ALL
     SELECT 1 FROM "PlatformCommunicationTemplate" WHERE "tenantId"=${tenantId}
       AND "audienceSpecJson" @> jsonb_build_object('components',jsonb_build_array(jsonb_build_object('sponsor',jsonb_build_object('sponsorOrganisationIds',jsonb_build_array(${organisationId}::text)))))
    ) AS linked`,
  ]);
  const blockers=[contacts&&"Kontakte",contracts&&"Verträge",engagements&&"Engagements",invoices&&"Rechnungen",parties&&"Finanz-Stammdaten",(threads||links||communications[0]?.linked)&&"Kommunikation"].filter(Boolean);
  if(blockers.length)throw new SponsorLifecycleError("Endgültiges Löschen nicht möglich: verknüpfte "+blockers.join(", ")+". Der Sponsor bleibt archiviert.");
  await tx.sponsorOrganisation.delete({where:{tenantId,id:organisationId,status:"INACTIVE"},select:{id:true}});
  await writeAuditRecord(tx,{tenantId,actorUserId,moduleKey:"sponsoring",entityType:"SponsorOrganisation",entityId:organisationId,action:"sponsor.deleted",beforeJson:{name:row.name,status:row.status}});
  return {id:row.id};
 });
}

/** Explicit channel decisions are independent of billing and are audited. */
export async function setSponsorChannelVisibility(input:Actor & {channel:"infoboard"|"website";visible:boolean;expected:boolean|null}){
 const {tenantId,organisationId,actorUserId,channel,visible,expected}=input;
 const field=channel==="infoboard"?"infoboardVisible":"websiteVisible";
 try { return await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "SponsorOrganisation" WHERE "tenantId"=${tenantId} AND id=${organisationId} FOR UPDATE`;
  const row=await tx.sponsorOrganisation.findFirst({where:{tenantId,id:organisationId},select:{id:true,status:true,infoboardVisible:true,websiteVisible:true}});
  if(!row)return null;
  if(row[field]!==expected)throw new SponsorLifecycleError("Freigabe wurde inzwischen geändert. Bitte neu laden.");
  if(row.status!=="ACTIVE")throw new SponsorLifecycleError("Archivierte Sponsoren können nicht veröffentlicht werden.");
  await tx.sponsorOrganisation.update({where:{tenantId,id:organisationId},data:channel==="infoboard"?{infoboardVisible:visible}:{websiteVisible:visible},select:{id:true}});
  await writeAuditRecord(tx,{tenantId,actorUserId,moduleKey:"sponsoring",entityType:"SponsorOrganisation",entityId:organisationId,action:"sponsor."+channel+".visibility",beforeJson:{visible:row[field]},afterJson:{visible}});
  return {id:row.id};
 });
 } catch (error) {
  if (isMissingSponsorVisibilityColumn(error)) throw new SponsorLifecycleError("Veröffentlichung nach Datenbank-Update verfügbar.",503);
  throw error;
 }
}
