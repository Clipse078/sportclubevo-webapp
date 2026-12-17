import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { MoveSettings } from "@/components/admin/training/MoveSettings";
import { canSetMovePolicy,readMovePolicy } from "@/lib/training/move-policy-admin";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { TrainingMoveQueue } from "@/components/admin/training/TrainingMoves";
import Link from "next/link";

export default async function Reservations(){
  const {user}=await requireAnyPermission([PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE,PERMISSIONS.TRAININGS_MANAGE,PERMISSIONS.EVENTS_MANAGE]);
  const tenant=user.activeTenantId;
  const policy=tenant&&user.id&&(!user.effectiveUserId||user.effectiveUserId===user.id)&&await canSetMovePolicy(tenant,user.id)?await readMovePolicy(tenant):null;
  return <PageShell>
    <SceWorkspaceChrome contextTabs={
    <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold [&>a]:inline-flex [&>a]:items-center [&>a]:min-h-11" aria-label="Spielbetrieb">
      <Link href="/dashboard/matchcenter">Spiele</Link><Link href="/dashboard/training">Training</Link>
      <Link href="/dashboard/tournamentcenter">Turniere</Link><Link href="/dashboard/veranstaltungen">Veranstaltungen</Link>
    </nav>}>
    <div className="mx-auto w-full max-w-5xl space-y-3 py-3">
    <h1 className="sce-type-page-title">Verschiebungsanfragen</h1>
    <p className="text-sm">Bis zur Freigabe bleibt der bisherige Termin reserviert.</p>
    <TrainingMoveQueue expanded/>
    {policy&&<MoveSettings initial={policy}/>}
    </div>
    </SceWorkspaceChrome>
  </PageShell>
}
