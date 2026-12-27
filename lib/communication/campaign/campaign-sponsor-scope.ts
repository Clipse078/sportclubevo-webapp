import { prisma } from "@/lib/db/prisma";
import { resolveSponsorAudienceAuthorization } from "@/lib/sponsoring/sponsor-authorization";
import { hasSponsorAudience, readPublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

import { restrictedSavedAudienceIds, savedAudienceIds } from "@/lib/communication/zielgruppen/saved-sponsor-scope";

type CampaignScopeRecord = { orchestrationMetaJson: unknown; audienceSpecJson: unknown };

// Partner advertising or sponsor audience selection is a separate domain from
// ordinary club campaigns. Missing legacy purpose does not hide sponsor rules.
function directSponsorScope(record:CampaignScopeRecord):boolean {
  return readPublicationPurpose(record.orchestrationMetaJson)==="PARTNER_ADVERTISING" || hasSponsorAudience(record.audienceSpecJson);
}

/** Compute the complete scope in one group-graph read for a list, rather
 * than repeating group lookups per displayed campaign or template. */
export async function restrictedSavedAudienceRecords<T extends {audienceSpecJson:unknown}>(
  tenantId:string, rows:readonly T[], options?:{allowInactive?:boolean},
):Promise<Set<T>> {
  const idsByRecord = new Map(rows.map(row => [row, savedAudienceIds(row.audienceSpecJson)]));
  const restricted = await restrictedSavedAudienceIds(tenantId, [...idsByRecord.values()].flat(), options);
  return new Set(rows.filter(row=>idsByRecord.get(row)!.some(id=>restricted.has(id))));
}

export async function restrictedCampaignRecords<T extends CampaignScopeRecord>(
  tenantId: string, rows: readonly T[],
): Promise<Set<T>> {
  const restricted=await restrictedSavedAudienceRecords(tenantId,rows,{allowInactive:true});
  return new Set(rows.filter(row => directSponsorScope(row) || restricted.has(row)));
}

export async function campaignNeedsSponsorScope(tenantId: string, record: CampaignScopeRecord): Promise<boolean> {
  return (await restrictedCampaignRecords(tenantId, [record])).size > 0;
}

export async function hasCampaignSponsorScope(tenantId:string,userId:string):Promise<boolean> {
  const tenant=await prisma.tenant.findFirst({where:{id:tenantId,status:"ACTIVE"},select:{key:true}});
  if(!tenant)return false;
  const access=await resolveSponsorAudienceAuthorization({tenantId,tenantKey:tenant.key,userId});
  return access.canSelectSponsorAudience;
}

export async function requireCampaignSponsorScope(tenantId:string,userId:string,...records:CampaignScopeRecord[]):Promise<void> {
  if((await restrictedCampaignRecords(tenantId, records)).size > 0 && !await hasCampaignSponsorScope(tenantId,userId)) {
    throw new TeamCommunicationForbiddenError("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  }
}

/** Never project restricted row titles, bodies, counts or references before
 * checking the second domain. This helper serves campaign/template read models. */
export async function visibleSponsorScopedRows<T extends CampaignScopeRecord>(
  tenantId: string, viewerUserId: string, rows: T[],
): Promise<T[]> {
  const restricted = await restrictedCampaignRecords(tenantId, rows);
  return restricted.size > 0 && !await hasCampaignSponsorScope(tenantId, viewerUserId)
    ? rows.filter(row => !restricted.has(row))
    : rows;
}
