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
import { computeAggregate, computeSlotCapacity, requestIsEffectivelyOpen } from "@/lib/communication/team/team-request-communication-service";
import { listTeamIdsWithTeamCommunicationView } from "@/lib/communication/team/team-communication-authorization-scope";
import { Board, type Shift } from "./board";

export const dynamic = "force-dynamic";

export default async function HelfereinsaetzePage({searchParams}:{searchParams:Promise<{team?:string;page?:string}>}) {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const {tenantId,userId,season} = await scope(prisma);
  const params = await searchParams;
  const visibleIds = await listTeamIdsWithTeamCommunicationView({tenantId,userId});
  const teams = await prisma.teamSeason.findMany({where:{...season,teamId:{in:visibleIds}},select:{teamId:true,displayName:true},orderBy:{displayName:"asc"}});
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
    // Bound query count across the page. The team and viewer were authorised above.
    const communicationId = { in:items.map(row=>row.id) };
    const [requests, recipients] = await Promise.all([
      prisma.platformCommunicationRequest.findMany({ where:{tenantId,communicationId},
        include:{ slots:{where:{tenantId},orderBy:{sortOrder:"asc"}} } }),
      prisma.platformCommunicationRecipientSnapshot.findMany({ where:{tenantId,communicationId,deliveryUserId:userId},
        select:{id:true,communicationId:true} }),
    ]);
    const slotId = {in:requests.flatMap(r=>r.slots.map(s=>s.id))};
    const [totals, own, roster] = await Promise.all([
      prisma.platformCommunicationRequestClaim.groupBy({by:["slotId"],where:{tenantId,slotId},_count:{_all:true}}),
      prisma.platformCommunicationRequestClaim.findMany({where:{tenantId,slotId,recipientSnapshotId:{in:recipients.map(r=>r.id)}},
        select:{slotId:true,recipientSnapshotId:true}}),
      access.canSend ? prisma.platformCommunicationRequestClaim.findMany({
        where:{tenantId,slotId,recipientSnapshot:{tenantId,communicationId,recipientKind:"INTERNAL_IN_APP",subjectPerson:{tenantId}}},
        orderBy:{claimedAt:"asc"}, select:{slotId:true,recipientSnapshot:{select:{communicationId:true,
          subjectPerson:{select:{firstName:true,lastName:true}}}}}}) : [],
    ]);
    const counts = new Map(totals.map(t=>[t.slotId,t._count._all]));
    const now = new Date();
    for (const row of items) {
      const r = requests.find(request=>request.communicationId===row.id);
      if (!r) continue;
      const ids = new Set(recipients.filter(rec=>rec.communicationId===row.id).map(rec=>rec.id));
      const mine = new Set(own.filter(c=>ids.has(c.recipientSnapshotId)).map(c=>c.slotId));
      const slots = r.slots.map(slot=>computeSlotCapacity(slot,counts.get(slot.id)??0,mine));
      const isOpen = requestIsEffectivelyOpen({...r,now});
      shifts.push({id:row.id,subject:row.subject,bodyText:row.bodyText,
        request:{requestId:r.id,kind:"REQUEST",lifecycle:r.lifecycle,deadlineAt:r.deadlineAt?.toISOString()??null,
          closedAt:r.closedAt?.toISOString()??null,eventId:r.eventId,isOpen,isExpired:r.lifecycle==="OPEN"&&!isOpen,
          canClaim:isOpen&&ids.size>0,canManage:access.canSend,canViewClaimantDetail:access.canSend,
          slots,aggregate:computeAggregate(slots),viewerClaimedSlotIds:slots.filter(s=>s.viewerHasClaim).map(s=>s.id)},
        roster:roster.flatMap(c=>{
          const person=c.recipientSnapshot.subjectPerson;
          const slot=slots.find(s=>s.id===c.slotId);
          return person && slot && c.recipientSnapshot.communicationId===row.id
            ? [{role:slot.label,name:person.firstName+" "+person.lastName}] : [];
        })});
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
