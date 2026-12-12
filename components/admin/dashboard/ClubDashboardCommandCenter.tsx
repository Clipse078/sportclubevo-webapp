import { Suspense } from "react";
import { finishSceHotfixLogin01DashboardTrace } from "@/lib/incident/sce-hotfix-login-01-trace";
import { SceHotfixLogin01DashboardClientMarks } from "@/components/admin/dashboard/SceHotfixLogin01DashboardClientMarks";
import { PersonalDashboardSectionPendingFallback } from "./PersonalDashboardSectionPendingFallback";
import ClubDashboardAttentionSectionAsync from "./sections/ClubDashboardAttentionSectionAsync";
import ClubDashboardProgrammeSectionAsync from "./sections/ClubDashboardProgrammeSectionAsync";
import ClubDashboardTasksSectionAsync from "./sections/ClubDashboardTasksSectionAsync";
import ClubDashboardQuickAccessSectionAsync from "./sections/ClubDashboardQuickAccessSectionAsync";
import type { ClubDashboardSectionsBaseProps } from "./sections/ClubDashboardSectionContext";

export type ClubDashboardCommandCenterProps = ClubDashboardSectionsBaseProps;

export default function ClubDashboardCommandCenter(props: ClubDashboardCommandCenterProps) {
  finishSceHotfixLogin01DashboardTrace();

  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="club-dashboard-command-center">
      <SceHotfixLogin01DashboardClientMarks />
      <div
        className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:gap-6"
        data-testid="personal-dashboard-workspace"
        data-sce-dashboard-layout="personal-day"
      >
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-6">
          <div className="order-2 min-w-0 xl:order-none">
            <Suspense fallback={<PersonalDashboardSectionPendingFallback mode="programme" />}>
              <ClubDashboardProgrammeSectionAsync {...props} />
            </Suspense>
          </div>
          <div className="order-3 min-w-0 empty:hidden xl:order-none">
            <Suspense fallback={<PersonalDashboardSectionPendingFallback mode="tasks" />}>
              <ClubDashboardTasksSectionAsync {...props} />
            </Suspense>
          </div>
        </div>
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-6">
          <div className="order-1 min-w-0 empty:hidden xl:order-none">
            <Suspense fallback={<PersonalDashboardSectionPendingFallback mode="attention" />}>
              <ClubDashboardAttentionSectionAsync {...props} />
            </Suspense>
          </div>
          <div className="order-4 min-w-0 space-y-6 xl:order-none">
            <Suspense fallback={<PersonalDashboardSectionPendingFallback mode="quick-access" />}>
              <ClubDashboardQuickAccessSectionAsync {...props} />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
