"use client";

import { InternalCommentsPanel } from "@/components/admin/communications/InternalCommentsPanel";
import { SectionCard } from "@/components/ui/page";

type Props = {
  tenantSlug: string;
  sponsorOrganisationId: string;
  canManage: boolean;
  currentUserId: string;
};

export function SponsorOrganisationInternalComments({
  tenantSlug,
  sponsorOrganisationId,
  canManage,
  currentUserId,
}: Props) {
  return (
    <SectionCard title="Interne Kommentare" className="mt-6">
      <InternalCommentsPanel
        tenantSlug={tenantSlug}
        targetType="SPONSOR_ORGANISATION"
        targetId={sponsorOrganisationId}
        canEdit={canManage}
        currentUserId={currentUserId}
      />
    </SectionCard>
  );
}