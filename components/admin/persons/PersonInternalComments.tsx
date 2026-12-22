"use client";
import { InternalCommentsPanel } from "@/components/admin/communications/InternalCommentsPanel";
import { SectionCard } from "@/components/ui/page";

export function PersonInternalComments({ tenantSlug, personId, currentUserId }: { tenantSlug: string; personId: string; currentUserId: string }) {
  return <section id="interne-kommentare" aria-label="Interne Kommentare" className="scroll-mt-24">
    <SectionCard title="Interne Kommentare">
      <InternalCommentsPanel tenantSlug={tenantSlug} targetType="PERSON" targetId={personId}
        currentUserId={currentUserId} canEdit />
    </SectionCard>
  </section>;
}
