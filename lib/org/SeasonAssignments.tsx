import { notFound,redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { addLink,changeOrder,linkVersion } from "./season-links";
import { reviewAccess,reviewContext } from "./website-review";
import type { PublicTeamSource,PublicUnitSource } from "./website-projection";

async function save(tenant:string,actor:string,season:string,teamSeasonId:string,expected:string,data:FormData){
  "use server";
  const ctx=await reviewContext();
  if(ctx.actor!==actor||ctx.tenant!==tenant||!await reviewAccess(tenant,true))notFound();
  const orgUnitId=String(data.get("unit")??"");
  const mode=data.get("mode");
  if(mode!=="primary"&&mode!=="secondary"&&mode!=="order")notFound();
  const primary=mode==="primary";
  const url="/dashboard/org-units?view=website&season="+encodeURIComponent(season);
  try {
    await prisma.$transaction(async tx=>{
      const team=await tx.teamSeason.findFirst({
        where:{id:teamSeasonId,seasonId:season,status:"ACTIVE",team:{tenantId:tenant,isActive:true}},
        select:{id:true,orgUnits:{where:{tenantId:tenant,orgUnit:{tenantId:tenant}},
          select:{orgUnitId:true,isPrimary:true,displayOrder:true}}}
      });
      const unit=await tx.orgUnit.findFirst({where:{tenantId:tenant,id:orgUnitId,status:"ACTIVE",archivedAt:null},select:{id:true}});
      if(!team||!unit)throw Error("Zuordnung prüfen");
      if(mode==="order"){
        const next=changeOrder(team.orgUnits,orgUnitId,data.get("order"),expected);
        const displayOrder=Number(data.get("order"));
        const result=await tx.teamSeasonOrgUnit.updateMany({
          where:{tenantId:tenant,teamSeasonId,orgUnitId,isPrimary:true},data:{displayOrder}
        });
        if(result.count!==1)throw Error("Zuordnung prüfen");
        await tx.auditLog.create({data:{tenantId:tenant,actorUserId:actor,moduleKey:"org",entityType:"TeamSeason",
          entityId:teamSeasonId,action:"org.primary.order",beforeJson:team.orgUnits,afterJson:next,metadataJson:{seasonId:season}}});
        return;
      }
      if(!primary){
        const current=team.orgUnits.find(l=>l.isPrimary);
        if(!current||!await tx.orgUnit.findFirst({where:{tenantId:tenant,id:current.orgUnitId,status:"ACTIVE",archivedAt:null},select:{id:true}}))
          throw Error("Haupteinheit prüfen");
      }
      const next=addLink(team.orgUnits,orgUnitId,primary,expected);
      if(primary)await tx.teamSeasonOrgUnit.updateMany({
        where:{tenantId:tenant,teamSeasonId,isPrimary:true,orgUnit:{tenantId:tenant}},
        data:{isPrimary:false}
      });
      if(team.orgUnits.some(l=>l.orgUnitId===orgUnitId)){
        const result=await tx.teamSeasonOrgUnit.updateMany({where:{tenantId:tenant,teamSeasonId,orgUnitId},data:{isPrimary:true}});
        if(result.count!==1)throw Error("Zuordnung prüfen");
      }else{
        await tx.teamSeasonOrgUnit.create({data:{tenantId:tenant,teamSeasonId,orgUnitId,isPrimary:primary}});
      }
      await tx.auditLog.create({data:{tenantId:tenant,actorUserId:actor,moduleKey:"org",entityType:"TeamSeason",
        entityId:teamSeasonId,action:primary?"org.primary.set":"org.secondary.add",
        beforeJson:team.orgUnits,afterJson:next,metadataJson:{seasonId:season}}});
    },{isolationLevel:"Serializable"});
  }catch{redirect(url+"&stale=1")}
  revalidatePath("/dashboard/org-units");
  redirect(url+"#season-links");
}

export function SeasonAssignments({tenant,actor,season,teams,units}:{
  tenant:string;actor:string;season:string;teams:PublicTeamSource[];units:PublicUnitSource[];
}) {
  const names=new Map(units.map(u=>[u.id,u.name]));
  const options=units.map(u=><option key={u.id} value={u.id}>{u.name}</option>);
  const select="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3";
  const valid=(t:PublicTeamSource)=>t.orgUnits.filter(l=>l.isPrimary).length===1&&t.orgUnits.some(l=>l.isPrimary&&names.has(l.orgUnitId));
  return <details className="scroll-mt-24 rounded-xl border border-slate-200 p-4" id="season-links">
    <summary className="cursor-pointer py-2 font-semibold">Teamzuordnung bearbeiten · {teams.length} Teams</summary>
    <p className="my-3">Gilt für die ausgewählte Saison und wird sofort im Verein gespeichert. Die bisherige Haupteinheit bleibt als zusätzliche Zuordnung erhalten.</p>
    {[...teams].sort((a,b)=>Number(valid(a))-Number(valid(b))).map(t=><details key={t.id} className="border-t border-slate-100">
      <summary className="cursor-pointer py-3">{t.displayName} · {valid(t)?t.orgUnits.filter(l=>l.isPrimary).map(l=>names.get(l.orgUnitId)).join(""):"Haupteinheit prüfen"}</summary>
      {valid(t)&&t.orgUnits.filter(l=>l.isPrimary).map(link=><form key={link.orgUnitId}
        className="my-3 flex flex-wrap items-end gap-3" action={save.bind(null,tenant,actor,season,t.id,linkVersion(t.orgUnits))}>
        <input type="hidden" name="unit" value={link.orgUnitId}/>
        <label className="min-w-0">Reihenfolge in der Hauptgruppe
          <input type="number" name="order" required min={0} max={999999} defaultValue={link.displayOrder} className={select}/>
        </label>
        <button className="fca-button-secondary min-h-11" name="mode" value="order">Reihenfolge speichern</button>
        <p className="w-full text-slate-600">Kleinere Zahlen zuerst, bei Gleichstand alphabetisch.</p>
      </form>)}
      <p>Weitere Einheiten · {t.orgUnits.filter(l=>!l.isPrimary).map(l=>names.get(l.orgUnitId)??"Inaktiv").join(", ")||"–"}</p>
      <form className="my-3 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" action={save.bind(null,tenant,actor,season,t.id,linkVersion(t.orgUnits))}>
        <label className="min-w-0">Einheit<select className={select} name="unit" required defaultValue=""><option value="">Bitte wählen</option>{options}</select></label>
        <label className="min-w-0">Zuordnung<select className={select} name="mode" required defaultValue="">
          <option value="">Bitte wählen</option><option value="primary">Als Haupteinheit</option>
          {valid(t)&&<option value="secondary">Zusätzlich zuweisen</option>}</select></label>
        <button className="fca-button-secondary min-h-11">Zuweisen</button>
      </form>
    </details>)}
  </details>;
}
