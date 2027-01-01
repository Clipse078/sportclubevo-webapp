import { getTranslations } from "next-intl/server";
import { PersonalAttention } from "@/components/ui/dashboard/PersonalAttention";
import SceWorkspaceSectionShell from "@/components/sce/workspace/SceWorkspaceSectionShell";
import { loadPersonalDashboardAttentionSectionOutcome } from "@/lib/dashboard/personal-dashboard-section-status";
import { PersonalDashboardSectionRetry } from "../PersonalDashboardSectionRetry";
import {
  toPersonalDashboardSectionContext,
  type ClubDashboardSectionsBaseProps,
} from "./ClubDashboardSectionContext";

export async function loadClubDashboardAttentionSectionAsyncNode(
  props: ClubDashboardSectionsBaseProps,
) {
  const [tAttention, tSection, outcome] = await Promise.all([
    getTranslations("PersonalDashboard.attention"),
    getTranslations("PersonalDashboard.sectionStatus"),
    loadPersonalDashboardAttentionSectionOutcome(toPersonalDashboardSectionContext(props)),
  ]);

  if (outcome.kind === "unavailable") {
    return null;
  }

  if (outcome.kind === "failed") {
    return (
      <SceWorkspaceSectionShell
        title={tAttention("sectionTitle")}
        testId="personal-dashboard-attention-section"
        bodyClassName="p-5"
      >
        <PersonalDashboardSectionRetry
          title={tSection("loadFailedTitle")}
          description={outcome.message}
          testId="personal-dashboard-attention-error"
        />
      </SceWorkspaceSectionShell>
    );
  }

  const { attention } = outcome.data;

  return (
    <SceWorkspaceSectionShell
      title={tAttention("sectionTitle")}
      href={attention.viewAllHref ?? undefined}
      linkLabel={attention.viewAllHref ? tAttention("openInbox") : undefined}
      testId="personal-dashboard-attention-section"
    >
      <div
        data-sce-section-readiness={
          outcome.degraded ? "degraded" : outcome.isEmpty ? "empty" : "ready"
        }
      >
      <PersonalAttention
        items={attention.items}
        totalCount={attention.totalCount}
        viewAllHref={attention.viewAllHref}
        operationalSourcesDegraded={attention.operationalSourcesDegraded}
        embeddedInSectionShell
      />
      </div>
    </SceWorkspaceSectionShell>
  );
}

export default async function ClubDashboardAttentionSectionAsync(props: ClubDashboardSectionsBaseProps) {
  return loadClubDashboardAttentionSectionAsyncNode(props);
}
