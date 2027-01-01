import Link from "next/link";
import { PageShell, SectionCard } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { prisma } from "@/lib/db/prisma";
import { getPersonFunctionLabel } from "@/lib/people/functions";
import { resolvePersonDomainPermissions } from "@/lib/people/person-domain-auth";
import { staffRoles } from "@/lib/teams/staff";
import { scope } from "./scope";
import { save } from "./actions";
import { expiryLabel, states, validDay } from "./planning";

export const dynamic = "force-dynamic";
const field = "min-h-11 min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3";
const labels = { CONTRACT:"Vertrag", QUALIFICATION:"Qualifikation", CERTIFICATE:"Nachweis", PERMIT:"Bewilligung" } as const;

export default async function TrainerStaffPage({searchParams}: {searchParams: Promise<Record<string,string | undefined>>}) {
  await requireAnyPermission(TENANT_ADMINISTRATION_PERMISSIONS);
  const ctx = await scope(prisma);
  const { tenantId, userId } = ctx;
  const params = await searchParams;
  const q = String(params.q ?? "").trim().slice(0,80);
  const day = params.day && validDay(params.day) ? String(params.day) : ctx.today;
  const page = Math.max(0,Math.min(10000,Number.parseInt(params.page ?? "0",10) || 0));
  const docs = ctx.documents && (await resolvePersonDomainPermissions(prisma,userId,tenantId)).canViewPrivateDocuments;
  const expiring = docs && params.show === "expiry";
  const filter = { tenantId, category: { in: Object.keys(labels) as (keyof typeof labels)[] },
    ...(expiring ? { expiryDate: { lt: new Date(Date.parse(ctx.today) + 61 * 86400000) } } : {}) };
  const teamSeason = { select: { displayName:true, teamId:true } };
  const [people, seasons] = await Promise.all([
    prisma.person.findMany({
      where: { ...ctx.people, AND: q.split(/\s+/).filter(Boolean).map(word => {
        const match = { contains:word, mode:"insensitive" as const };
        return { OR:[{ firstName:match },{ lastName:match }] };
      }), ...(expiring ? { personDocuments:{ some: filter } } : {}) },
      orderBy:[{ lastName:"asc" },{ firstName:"asc" },{ id:"asc" }], skip:page*20, take:21,
      select: { id:true, firstName:true,lastName:true,isTrainer:true,
        personAssignments:{ where:ctx.assignments, select:{ functionKey:true } },
        staffAvailability:{ where:{ tenantId, day }, select:{state:true,updatedAt:true} },
        trainerTeamMembers:{ where:ctx.teams ? ctx.trainers : { OR: [] }, select:{ teamSeason,roleLabel:true } },
        staffAssignments:{ where:ctx.teams ? { teamSeason:ctx.season } : { OR: [] }, select:{ teamSeason, role:true } },
        personDocuments:docs && { where:filter, select:{ title:true,expiryDate:true,issueDate:true,category:true }, orderBy:{expiryDate:"asc"} },
      },
    }),
    ctx.allocate ? prisma.teamSeason.findMany({ where:ctx.season, select:{id:true,displayName:true}, orderBy:{displayName:"asc"} }) : [],
  ]);
  const link = (index:number) => "?" + new URLSearchParams({q,day,page:String(index),show:expiring?"expiry":"all"});
  return <PageShell fullWidth><ListPagePattern eyebrow="Personen & Teams" title="Trainer & Staff"
    description="Einsatzbereitschaft und Teamrollen der aktuellen Saison."
    breadcrumbs={[{label:"Dashboard",href:"/dashboard"},{label:"Trainer & Staff"}]}>
    <SectionCard title="Einsatzplanung">
      <form className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 flex-1 gap-1">Name<input className={field} type="search" name="q" defaultValue={q} /></label>
        <label className="grid gap-1">Tag<input type="date" required name="day" defaultValue={day} className={field}/></label>
        {docs && <select className={field} name="show" defaultValue={expiring?"expiry":"all"} aria-label="Nachweise">
          <option value="all">Alle Profile</option><option value="expiry">Abgelaufen oder in 60 Tagen fällig</option>
        </select>}
        <button className="fca-button-primary">Anzeigen</button>
      </form>
      {params.result && <p role="status">{params.result==="ok"?"Gespeichert.":"Änderung nicht möglich. Bitte Angaben und aktuelle Zuordnung prüfen."}</p>}
    </SectionCard>
    {!people.length && <p>Keine passenden Profile gefunden.</p>}
    {people.slice(0,20).map(person=>{
      const availability = person.staffAvailability[0];
      const action = save.bind(null,tenantId,person.id,day);
      const roles = [...new Set([...(person.isTrainer?["Trainer"]:[]),...person.personAssignments.map(a=>getPersonFunctionLabel(a.functionKey))])];
      const teams = !ctx.teams ? [] : [...(person.staffAssignments??[]).map(a=>({ ...a.teamSeason, label:"Staff · "+staffRoles[a.role] })),
        ...(person.trainerTeamMembers??[]).map(a=>({ ...a.teamSeason,label:"Trainerzugang · "+(a.roleLabel||"Trainer") }))];
      return <SectionCard key={person.id} title={person.firstName+" "+person.lastName}>
        <div className="grid gap-4 md:grid-cols-2 text-sm [overflow-wrap:anywhere]">
          <div className="grid content-start gap-2">
            <p>{roles.join(" · ") || "Staff"}</p>
            {teams.map((team,i)=><Link key={i} className="font-semibold underline" href={"/dashboard/teams/"+team.teamId+"/trainerteam"}>{team.displayName} · {team.label}</Link>)}
            <Link className="underline" href={"/dashboard/persons/"+person.id}>Profil{docs?" und Dokumente":""} öffnen →</Link>
            {ctx.allocate && seasons.length>0 && <details><summary className="cursor-pointer py-3">Team zuordnen</summary>
              <form action={action} className="grid gap-2">
                <input type="hidden" name="q" value={q}/>
                <p>Die Staff-Funktion erteilt keinen Trainerzugang und keine zusätzlichen Rechte.</p>
                <select name="season" className={field} required aria-label="Team" defaultValue=""><option value="" disabled>Team wählen</option>
                  {seasons.map(s=><option key={s.id} value={s.id}>{s.displayName}</option>)}</select>
                <select name="role" aria-label="Funktion" className={field}>{Object.entries(staffRoles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
                <button className="fca-button-secondary">Zuordnen</button>
              </form></details>}
          </div>
          <div className="grid min-w-0 content-start gap-2">
            <strong>Verfügbarkeit · {day.split("-").reverse().join(".")}</strong>
            {ctx.edit && day>=ctx.today ? <form action={action} className="flex flex-wrap gap-2" key={day+availability?.updatedAt}>
              <input type="hidden" name="version" value={availability?.updatedAt.toISOString()??""}/>
              <input type="hidden" name="q" value={q}/>
              <select name="state" className={field} aria-label="Verfügbarkeit" defaultValue={availability?.state??"clear"}>
                <option value="clear">Ungeklärt</option>{Object.entries(states).map(([key,label])=><option key={key} value={key}>{label}</option>)}
              </select><button className="fca-button-secondary">Speichern</button>
            </form> : <span>{states[availability?.state as keyof typeof states]??"Ungeklärt"}</span>}
            {docs && <strong>Qualifikationen, Lizenzen & Verträge</strong>}
            {docs && !person.personDocuments.length && <p>Keine Nachweise hinterlegt.</p>}
            {person.personDocuments?.map((d,i)=>{
              const status=expiryLabel(d.expiryDate,ctx.today);
              return <p key={i}>{labels[d.category as keyof typeof labels]} · {d.title}
                {d.issueDate && " · ab "+d.issueDate.toLocaleDateString("de-CH",{timeZone:"UTC"})}
                <br/><span className={status==="Gültig bis"?"":"font-semibold"}>{status} {d.expiryDate?.toLocaleDateString("de-CH",{timeZone:"UTC"})}</span></p>;
            })}
          </div>
        </div>
      </SectionCard>;
    })}
    <div className="flex gap-3">{page>0 && <Link href={link(page-1)}>Zurück</Link>}{people.length>20 && <Link href={link(page+1)}>Weiter →</Link>}</div>
  </ListPagePattern></PageShell>;
}
