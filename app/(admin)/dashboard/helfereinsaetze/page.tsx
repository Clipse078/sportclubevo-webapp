import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell, SectionCard } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { prisma } from "@/lib/db/prisma";
import { scope } from "./scope";
import { requireTeamCommunicationPageAccess } from "@/lib/communication/team/require-team-communication-access";
import { communicationIsDraftOnly, ACCEPTANCE_DRAFT_ONLY_NOTICE } from "@/lib/communication/acceptance-draft-policy";
import { loadRequestTimelineBatch, listRequestClaimantDetail } from "@/lib/communication/team/team-request-communication-service";
import { Board, type Shift } from "./board";

export const dynamic = "force-dynamic";

export default async function HelfereinsaetzePage({searchParams}:{searchParams:Promise<{team?:string;page?:string}>}) {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const {tenantId,userId,season} = await scope(prisma);
  const params = await searchParams;
  const teams = await prisma.teamSeason.findMany({where:season,select:{teamId:true,displayName:true},orderBy:{displayName:"asc"}});
  const page = Math.min(10000,Math.max(0,Number.parseInt(params.page??"0",10)||0));
  const selected = teams.find(t=>t.teamId===params.team);
  const teamId = selected?.teamId;
  if (params.team && !selected) notFound();
  const draft = communicationIsDraftOnly();
  let more = false;
  let publish = false;
  const shifts: Shift[] = [];
  if (teamId) {
    const access = await requireTeamCommunicationPageAccess(teamId);
    if (access.tenantId!==tenantId || access.userId!==userId) notFound();
    publish = access.canSend && !draft;
    const rows = await prisma.platformCommunication.findMany({
      where:{tenantId,kind:"REQUEST",status:"PUBLISHED",publishedAt:{not:null},
        conversation:{tenantId,teamId,contextKind:"TEAM",conversationKind:"TEAM_GENERAL",namedThreadSlug:""}},
      select:{id:true,subject:true,bodyText:true,kind:true},
      orderBy:[{publishedAt:"desc"},{id:"desc"}],skip:page*8,take:9,
    });
    more = rows.length>8;
    const items = rows.slice(0,8);
    const timeline = await loadRequestTimelineBatch({tenantId,teamId,viewerUserId:userId,viewerCanSend:access.canSend,
      items:items.map(row=>({communicationId:row.id,kind:row.kind}))});
    for (const row of items) {
      const request = timeline.get(row.id);
      if (!request) continue;
      const claims = access.canSend && request.canViewClaimantDetail
        ? await listRequestClaimantDetail({tenantId,teamId,communicationId:row.id,viewerCanSend:access.canSend}) : [];
      shifts.push({id:row.id,subject:row.subject,bodyText:row.bodyText,request,
        roster:claims.map(c=>({role:request.slots.find(s=>s.id===c.slotId)?.label??"Schicht",name:c.subjectName}))});
    }
  }
  const link = (n:number)=>"?" + new URLSearchParams({team:teamId??"",page:String(n)});
  return <PageShell fullWidth><ListPagePattern eyebrow="Vereinsbetrieb" title="Helfereinsätze"
    description="Schichten für Turniere, Veranstaltungen und Vereinsaufgaben koordinieren."
    breadcrumbs={[{label:"Dashboard",href:"/dashboard"},{label:"Helfereinsätze"}]}>
    <SectionCard title="Einsatzplanung">
      <form className="flex flex-wrap gap-3">
        <select required name="team" aria-label="Team" defaultValue={teamId??""} className="min-h-11 min-w-0 max-w-full rounded-lg border px-3">
          <option value="" disabled>Team wählen</option>
          {teams.map(t=><option value={t.teamId} key={t.teamId}>{t.displayName}</option>)}
        </select><button className="fca-button-primary">Einsätze anzeigen</button>
      </form>
      {!teams.length && <p>Keine aktiven Teams in dieser Saison.</p>}
      {draft && <p className="mt-3 text-sm">{ACCEPTANCE_DRAFT_ONLY_NOTICE}</p>}
    </SectionCard>
    {selected && teamId && <SectionCard title={selected.displayName} description="Zusagen und Änderungen gelten auch in der Teamkommunikation.">
      <Board key={link(page)} teamId={teamId} shifts={shifts} publish={publish}/>
      <nav className="mt-4 flex flex-wrap gap-4 text-sm" aria-label="Einsatzseiten">
        {page>0 && <Link href={link(page-1)}>Neuere Einsätze</Link>}
        {more && <Link href={link(page+1)}>Ältere Einsätze</Link>}
        <Link href={"/dashboard/teams/"+teamId+"/kommunikation"}>Zur Teamkommunikation →</Link>
      </nav>
    </SectionCard>}
  </ListPagePattern></PageShell>;
}
