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
    <nav className="flex flex-wrap gap-4 text-sm font-semibold" aria-label="Spielbetrieb">
      <Link href="/dashboard/matchcenter">Spiele</Link><Link href="/dashboard/training">Training</Link>
      <Link href="/dashboard/tournamentcenter">Turniere</Link><Link href="/dashboard/veranstaltungen">Veranstaltungen</Link>
    </nav>}>
    <div className="mx-auto w-full max-w-5xl space-y-5 py-5">
    <h1 className="sce-type-page-title">Spielbetrieb</h1>
    <p className="text-sm">Bei offenen Anfragen bleibt der bisherige Termin reserviert. Erst die Freigabe durch eine andere berechtigte Person verschiebt den Termin.</p>
    {policy&&<MoveSettings initial={policy}/>}
    <TrainingMoveQueue expanded/>
    </div>
    </SceWorkspaceChrome>
  </PageShell>
}
