/**
 * Scope usage references to the viewer's current club communication rights,
 * not the fact that they can read or manage the template itself.
 */
import { prisma } from "@/lib/db/prisma";
import { vorlageKindLabel } from "@/lib/communication/templates/vorlagen-display";
import { resolveClubCommunicationAuthorization } from "@/lib/communication/club/club-communication-authorization";
import { visibleSponsorScopedRows } from "@/lib/communication/campaign/campaign-sponsor-scope";
import type { PlatformCommunicationStatus } from "@prisma/client";

const MAX_LIST_ITEMS = 12;
const MAX_SCANNED = 2000;

type Viewer = { tenantId: string; tenantKey: string; userId: string };

export type TemplateUsageReference = {
  id: string;
  label: string;
  href: string;
  status: string;
  kind: string;
};

export type TemplateUsageSummary = {
  references: TemplateUsageReference[];
  /** Count of visible rows within the bounded read, never total private use. */
  totalCount: number;
  truncated: boolean;
};

function communicationHref(kind: string, id: string): string {
  return kind === "CAMPAIGN" ? `/dashboard/communication/kampagnen/${id}` : `/dashboard/communication/mitteilungen/${id}`;
}

function communicationLabel(input: {
  kind: string;
  internalName: string | null;
  subject: string | null;
}): string {
  return input.internalName?.trim() || input.subject?.trim() || vorlageKindLabel(input.kind);
}

const published: PlatformCommunicationStatus[] = ["PUBLISHED", "ARCHIVED"];
const all: PlatformCommunicationStatus[] = [...published, "DRAFT", "READY"];

async function loadVisibleUsageRows(viewer: Viewer, templateIds: readonly string[]) {
  if (!templateIds.length) return [];
  const access = await resolveClubCommunicationAuthorization(viewer);
  if (!access.canView) return [];
  const rows = await prisma.platformCommunication.findMany({
    where: {
      tenantId: viewer.tenantId,
      sourcePlatformTemplateId: { in: [...templateIds] },
      conversation: {
        tenantId: viewer.tenantId, contextKind: "ORGANISATION",
        conversationKind: "ORG_GENERAL", teamId: null,
      },
      kind: { in: ["CAMPAIGN", "ANNOUNCEMENT", "MESSAGE", "ALERT"] },
      status: { in: access.canSend ? all : published },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: MAX_SCANNED,
    select: {
      id: true, kind: true, status: true, internalName: true, subject: true,
      sourcePlatformTemplateId: true, audienceSpecJson: true, orchestrationMetaJson: true,
    },
  });
  const sponsorVisible = await visibleSponsorScopedRows(viewer.tenantId, viewer.userId, rows);
  const latest = await resolveClubCommunicationAuthorization(viewer);
  if (!latest.canView) return [];
  // No global count, hidden-row total, or private record title is returned.
  return latest.canSend ? sponsorVisible : sponsorVisible.filter(row => published.includes(row.status));
}

export async function getTemplateUsageSummary(
  viewer: Viewer,
  templateId: string,
): Promise<TemplateUsageSummary> {
  const visible = await loadVisibleUsageRows(viewer, [templateId]);
  return {
    totalCount: visible.length,
    truncated: visible.length > MAX_LIST_ITEMS,
    references: visible.slice(0, MAX_LIST_ITEMS).map((row) => ({
      id: row.id, kind: row.kind, status: row.status,
      label: communicationLabel(row), href: communicationHref(row.kind, row.id),
    })),
  };
}

export async function countTemplateUsageByIds(
  viewer: Viewer,
  templateIds: string[],
): Promise<Record<string, number>> {
  const rows = await loadVisibleUsageRows(viewer, templateIds);
  const counts: Record<string, number> = Object.create(null);
  for (const row of rows) {
    if (row.sourcePlatformTemplateId) counts[row.sourcePlatformTemplateId] = (counts[row.sourcePlatformTemplateId] ?? 0) + 1;
  }
  return counts;
}
