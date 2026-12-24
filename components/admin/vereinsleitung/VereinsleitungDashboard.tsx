import VereinsleitungGoalsCard from "@/components/admin/vereinsleitung/VereinsleitungGoalsCard";
import VereinsleitungInitiativesCard from "@/components/admin/vereinsleitung/VereinsleitungInitiativesCard";
import VereinsleitungKpiCard from "@/components/admin/vereinsleitung/VereinsleitungKpiCard";
import VereinsleitungMeetingsCard from "@/components/admin/vereinsleitung/VereinsleitungMeetingsCard";
import GovernancePendingCard from "@/components/admin/vereinsleitung/GovernancePendingCard";
import GovernanceStaleCard from "@/components/admin/vereinsleitung/GovernanceStaleCard";
import type { TargetOverviewCard } from "@/lib/targets/queries";
import type { MeetingCardItem } from "@/lib/meetings/queries";
import type { InitiativeListItem } from "@/lib/initiatives/queries";
import type { KpiItem } from "@/components/admin/vereinsleitung/VereinsleitungKpiCard";
import type { BoardOverviewAccess, GovernanceOverviewData } from "@/lib/dashboard/governance-overview";

type VereinsleitungDashboardProps = {
  targets?: TargetOverviewCard[];
  meetings?: MeetingCardItem[];
  initiatives?: InitiativeListItem[];
  kpis?: KpiItem[];
  governance?: GovernanceOverviewData;
  access: BoardOverviewAccess;
};

export default function VereinsleitungDashboard({
  targets = [],
  meetings = [],
  initiatives = [],
  kpis = [],
  governance,
  access,
}: VereinsleitungDashboardProps) {
  const pending = governance?.pendingApprovals ?? [];
  const overdue = governance?.overdueActions ?? [];
  const stale = governance?.staleTargets ?? [];
  const drafts = governance?.templateDrafts ?? [];

  return (
    <div className="space-y-5">
      <VereinsleitungKpiCard items={kpis} />
      {access.targets || access.initiatives ? (
        <div className={access.targets && access.initiatives ? "grid min-w-0 gap-5 lg:grid-cols-2" : "min-w-0"}>
          {access.targets ? <VereinsleitungGoalsCard targets={targets} /> : null}
          {access.initiatives ? <VereinsleitungInitiativesCard initiatives={initiatives} /> : null}
        </div>
      ) : null}
      {access.meetings ? <VereinsleitungMeetingsCard meetings={meetings} /> : null}
      <section className="grid min-w-0 gap-5 lg:grid-cols-2">
        <GovernancePendingCard
          pendingApprovals={pending}
          overdueActions={access.meetings ? overdue : null}
        />
        <GovernanceStaleCard
          staleTargets={access.targets ? stale : null}
          templateDrafts={drafts}
        />
      </section>
    </div>
  );
}
