import { dashboardPhase } from "@/lib/dashboard/preview-startup";
import { Suspense } from "react";
import { finishSceHotfixLogin01DashboardTrace } from "@/lib/incident/sce-hotfix-login-01-trace";
import { SceHotfixLogin01DashboardClientMarks } from "@/components/admin/dashboard/SceHotfixLogin01DashboardClientMarks";
import { PersonalDashboardSectionPendingFallback } from "./PersonalDashboardSectionPendingFallback";
import ClubDashboardAttentionSectionAsync from "./sections/ClubDashboardAttentionSectionAsync";
import ClubDashboardProgrammeSectionAsync from "./sections/ClubDashboardProgrammeSectionAsync";
import ClubDashboardTasksSectionAsync from "./sections/ClubDashboardTasksSectionAsync";
import ClubDashboardQuickAccessSectionAsync from "./sections/ClubDashboardQuickAccessSectionAsync";
import { toPersonalDashboardSectionContext, type ClubDashboardSectionsBaseProps } from "./sections/ClubDashboardSectionContext";

export type ClubDashboardCommandCenterProps = ClubDashboardSectionsBaseProps;

export default function ClubDashboardCommandCenter(props: ClubDashboardCommandCenterProps) {
  finishSceHotfixLogin01DashboardTrace();
  // React cache compares object arguments by identity. Share only within this render.
  const sectionContext = toPersonalDashboardSectionContext(props);

  return (
    <div className="@container flex min-w-0 flex-col gap-4" data-testid="club-dashboard-command-center">
      <SceHotfixLogin01DashboardClientMarks />
      {/* Resolve optional rows together so a disappearing placeholder never moves the programme. */}
      <Suspense fallback={<PersonalDashboardSectionPendingFallback mode="workspace" />}>
        <div
          className="grid min-w-0 items-start gap-4 @min-[52rem]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
          data-sce-authorized-ms={dashboardPhase()}
          data-testid="personal-dashboard-workspace"
          data-sce-dashboard-layout="personal-day"
        >
          <div className="contents @min-[52rem]:flex @min-[52rem]:min-w-0 @min-[52rem]:flex-col @min-[52rem]:gap-4">
            <div className="order-2 min-w-0 @min-[52rem]:order-none">
              <ClubDashboardProgrammeSectionAsync {...props} sectionContext={sectionContext} />
            </div>
            <div className="order-3 min-w-0 empty:hidden @min-[52rem]:order-none">
              <ClubDashboardTasksSectionAsync {...props} sectionContext={sectionContext} />
            </div>
          </div>
          <div className="contents @min-[52rem]:flex @min-[52rem]:min-w-0 @min-[52rem]:flex-col @min-[52rem]:gap-4">
            <div className="order-1 min-w-0 empty:hidden @min-[52rem]:order-none">
              <ClubDashboardAttentionSectionAsync {...props} sectionContext={sectionContext} />
            </div>
            <div className="order-4 min-w-0 space-y-4 @min-[52rem]:order-none">
              <ClubDashboardQuickAccessSectionAsync {...props} sectionContext={sectionContext} />
            </div>
          </div>
        </div>
      </Suspense>
    </div>
  );
}
