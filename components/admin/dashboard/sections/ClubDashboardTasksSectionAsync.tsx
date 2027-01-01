import { personalTaskRevision } from "@/lib/dashboard/personal-task-revision";
import { PersonalTaskRefresh } from "../PersonalTaskRefresh";
import { getTranslations } from "next-intl/server";
import { buildPersonalInboxFilterHref } from "@/lib/personal-actions/aufgaben-scope";
import { PersonalTasksPreview, PersonalTasksTitle } from "@/components/ui/dashboard/PersonalTasksPreview";
import SceWorkspaceSectionShell from "@/components/sce/workspace/SceWorkspaceSectionShell";
import { loadPersonalDashboardTasksSectionOutcome } from "@/lib/dashboard/personal-dashboard-section-status";
import { PersonalDashboardSectionRetry } from "../PersonalDashboardSectionRetry";
import {
  toPersonalDashboardSectionContext,
  type ClubDashboardSectionsBaseProps,
} from "./ClubDashboardSectionContext";

export async function loadClubDashboardTasksSectionAsyncNode(
  props: ClubDashboardSectionsBaseProps,
) {
  const [tTasks, tSection, outcome] = await Promise.all([
    getTranslations("PersonalDashboard.tasks"),
    getTranslations("PersonalDashboard.sectionStatus"),
    loadPersonalDashboardTasksSectionOutcome(toPersonalDashboardSectionContext(props)),
  ]);

  if (outcome.kind === "unavailable") {
    return null;
  }

  if (outcome.kind === "failed") {
    return (
      <SceWorkspaceSectionShell
        title={tTasks("title")}
        testId="personal-dashboard-tasks-section"
        bodyClassName="p-5"
      >
        <PersonalTaskRefresh />
        <PersonalDashboardSectionRetry
          title={tSection("loadFailedTitle")}
          description={tTasks("refreshFailed")}
          testId="personal-dashboard-tasks-error"
        />
      </SceWorkspaceSectionShell>
    );
  }

  return (
    <SceWorkspaceSectionShell
      title={<PersonalTasksTitle label={tTasks("title")} count={outcome.data.count == null ? null : tTasks("openCount", { count: outcome.data.count })} />}
      href={buildPersonalInboxFilterHref("tasks")}
      linkLabel={tTasks("viewAll")}
      testId="personal-dashboard-tasks-section"
    >
      <PersonalTaskRefresh revision={personalTaskRevision(outcome.data)} />
      <div data-sce-section-readiness={outcome.isEmpty ? "empty" : "ready"}>
        <PersonalTasksPreview previewItems={outcome.data.preview} totalCount={outcome.data.count} urgency={outcome.data.urgency} embedded />
      </div>
    </SceWorkspaceSectionShell>
  );
}

export default async function ClubDashboardTasksSectionAsync(props: ClubDashboardSectionsBaseProps) {
  return loadClubDashboardTasksSectionAsyncNode(props);
}
