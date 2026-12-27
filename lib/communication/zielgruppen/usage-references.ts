/** Viewer-scoped, bounded Zielgruppe usage. A group read right alone must
 * never disclose another domain's metadata or hidden usage counts. */
import "server-only";
import { prisma } from "@/lib/db/prisma";
import { resolveClubCommunicationAuthorization } from "@/lib/communication/club/club-communication-authorization";
import { resolvePlatformTemplateAuthorization } from "@/lib/communication/templates/platform-template-authorization";
import { visibleSponsorScopedRows } from "@/lib/communication/campaign/campaign-sponsor-scope";
import { savedAudienceIds } from "./saved-sponsor-scope";
import type { PlatformCommunicationStatus } from "@prisma/client";

const MAX_COMMUNICATION_SCAN = 500;
const MAX_LIST_ITEMS = 8;
const published: PlatformCommunicationStatus[] = ["PUBLISHED", "ARCHIVED"];
const all: PlatformCommunicationStatus[] = [...published, "DRAFT", "READY"];

export type ZielgruppeUsageViewer = { tenantId: string; tenantKey: string; userId: string };

export type ZielgruppeUsageReference = {
  kind: "CAMPAIGN" | "CLUB_MESSAGE" | "TEMPLATE" | "REQUIREMENT" | "REGISTRATION";
  id: string;
  label: string;
  href: string | null;
  statusHint?: string | null;
};

export type ZielgruppeUsageSummary = {
  references: ZielgruppeUsageReference[];
  truncated: boolean;
};

async function visibleUsageByGroup(viewer: ZielgruppeUsageViewer, groupIds: readonly string[]) {
  const index = new Map<string, ZielgruppeUsageReference[]>();
  if (!groupIds.length) return index;
  const [commAccess, templateAccess] = await Promise.all([
    resolveClubCommunicationAuthorization(viewer),
    resolvePlatformTemplateAuthorization(viewer),
  ]);
  const [communications, templates] = await Promise.all([
    commAccess.canView ? prisma.platformCommunication.findMany({
      where: {
        tenantId: viewer.tenantId,
        conversation: { tenantId: viewer.tenantId, contextKind: "ORGANISATION", conversationKind: "ORG_GENERAL", teamId: null },
        kind: { in: ["CAMPAIGN", "ANNOUNCEMENT", "MESSAGE", "ALERT"] },
        status: { in: commAccess.canSend ? all : published },
      },
      orderBy: [{updatedAt:"desc"},{id:"asc"}],
      take: MAX_COMMUNICATION_SCAN,
      select: { id:true,kind:true,status:true,internalName:true,subject:true,audienceSpecJson:true,orchestrationMetaJson:true },
    }) : [],
    templateAccess.canView ? prisma.platformCommunicationTemplate.findMany({
      where: { tenantId: viewer.tenantId, archivedAt: null },
      orderBy: [{updatedAt:"desc"},{id:"asc"}],
      take: MAX_COMMUNICATION_SCAN,
      select: { id:true,name:true,kind:true,status:true,audienceSpecJson:true,orchestrationMetaJson:true },
    }) : [],
  ]);
  const [latestComm, latestTemplate] = await Promise.all([
    resolveClubCommunicationAuthorization(viewer),
    resolvePlatformTemplateAuthorization(viewer),
  ]);
  const visibleCommunications = latestComm.canView
    ? await visibleSponsorScopedRows(viewer.tenantId, viewer.userId, latestComm.canSend ? communications : communications.filter(row=>published.includes(row.status)))
    : [];
  const visibleTemplates = latestTemplate.canView
    ? await visibleSponsorScopedRows(viewer.tenantId, viewer.userId, templates)
    : [];
  const groupSet = new Set(groupIds);
  const add = (audience:unknown,reference:ZielgruppeUsageReference) => {
    for (const id of savedAudienceIds(audience)) {
      if (!groupSet.has(id)) continue;
      const refs = index.get(id) ?? [];
      refs.push(reference);
      index.set(id,refs);
    }
  };
  for (const row of visibleCommunications) {
    add(row.audienceSpecJson,{
      kind: row.kind === "CAMPAIGN" ? "CAMPAIGN" : "CLUB_MESSAGE",
      id: row.id,
      label: row.internalName?.trim() || row.subject?.trim() || (row.kind === "CAMPAIGN" ? "Kampagne" : "Mitteilung"),
      href: row.kind === "CAMPAIGN" ? `/dashboard/communication/kampagnen/${row.id}` : `/dashboard/communication/mitteilungen/${row.id}`,
      statusHint: row.status,
    });
  }
  for (const row of visibleTemplates) {
    add(row.audienceSpecJson,{kind:"TEMPLATE",id:row.id,label:row.name,href:`/dashboard/communication/vorlagen/${row.id}`,statusHint:row.status});
  }
  // Requirements/registration references are deliberately excluded until those
  // domains can authorise their own row-level metadata for this viewer.
  return index;
}

/** One bounded pair of domain reads per list, not four queries per group.
 * Count only visible direct references in the scanned rows. */
export async function countZielgruppeUsageByIds(viewer: ZielgruppeUsageViewer, groupIds: readonly string[]) {
  const index = await visibleUsageByGroup(viewer, groupIds);
  return new Map([...index].map(([id,refs])=>[id,refs.length]));
}

export async function getZielgruppeUsageSummary(
  viewer: ZielgruppeUsageViewer,
  targetGroupId: string,
): Promise<ZielgruppeUsageSummary> {
  const references = (await visibleUsageByGroup(viewer,[targetGroupId])).get(targetGroupId) ?? [];
  return { references:references.slice(0,MAX_LIST_ITEMS), truncated:references.length>MAX_LIST_ITEMS };
}
