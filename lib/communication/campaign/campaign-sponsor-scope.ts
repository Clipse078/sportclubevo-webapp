import { prisma } from "@/lib/db/prisma";
import { resolveSponsorAudienceAuthorization } from "@/lib/sponsoring/sponsor-authorization";
import { hasSponsorAudience, readPublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";

type CampaignScopeRecord = { orchestrationMetaJson: unknown; audienceSpecJson: unknown };

// Partner advertising or sponsor audience selection is a separate domain from
// ordinary club campaigns. Missing legacy purpose does not hide sponsor rules.
export function campaignNeedsSponsorScope(record:CampaignScopeRecord):boolean {
  return readPublicationPurpose(record.orchestrationMetaJson)==="PARTNER_ADVERTISING" || hasSponsorAudience(record.audienceSpecJson);
}

export async function hasCampaignSponsorScope(tenantId:string,userId:string):Promise<boolean> {
  const tenant=await prisma.tenant.findFirst({where:{id:tenantId,status:"ACTIVE"},select:{key:true}});
  if(!tenant)return false;
  const access=await resolveSponsorAudienceAuthorization({tenantId,tenantKey:tenant.key,userId});
  return access.canSelectSponsorAudience;
}

export async function requireCampaignSponsorScope(tenantId:string,userId:string,...records:CampaignScopeRecord[]):Promise<void> {
  if(records.some(campaignNeedsSponsorScope) && !await hasCampaignSponsorScope(tenantId,userId)) {
    throw new TeamCommunicationForbiddenError("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  }
}

/** Never project restricted row titles, bodies, counts or references before
 * checking the second domain. This helper serves campaign/template read models. */
export async function visibleSponsorScopedRows<T extends CampaignScopeRecord>(
  tenantId: string, viewerUserId: string, rows: T[],
): Promise<T[]> {
  return rows.some(campaignNeedsSponsorScope) && !await hasCampaignSponsorScope(tenantId, viewerUserId)
    ? rows.filter(row => !campaignNeedsSponsorScope(row))
    : rows;
}
