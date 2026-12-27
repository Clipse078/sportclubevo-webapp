import type {ReactNode} from "react";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { activeRootedOrgUnitWhere } from "./active-unit-tree";
import { scopedSeasonPlacements, seasonPlacementSelect } from "./season-placement-privacy";
import { addLink,changeOrder } from "./season-links";
import { reviewAccess,reviewContext } from "./website-review";
import { assignmentHistory } from "./assignment-history";
import { TeamEditor, type EditorTeam, type EditorUnit, type SaveResult } from "./TeamEditor";

async function save(tenant:string,actor:string,season:string,_prior:SaveResult,data:FormData):Promise<SaveResult>{
  "use server";
  const ctx=await reviewContext();
  if(ctx.actor!==actor||ctx.tenant!==tenant||!await reviewAccess(tenant,true))notFound();
  const teamSeasonId=data.get("team"),expected=data.get("version"),orgUnitId=data.get("unit");
  if(["team","version","mode","unit"].some(k=>data.getAll(k).length!==1)||
     typeof teamSeasonId!=="string"||typeof expected!=="string"||typeof orgUnitId!=="string"||
     !teamSeasonId||!orgUnitId||data.getAll("order").length>1)notFound();
  const mode=data.get("mode");
  if(mode!=="primary"&&mode!=="secondary"&&mode!=="order")notFound();
  const primary=mode==="primary";
  try {
    await prisma.$transaction(async tx=>{
      const rawTeam=await tx.teamSeason.findFirst({
        where:{id:teamSeasonId,seasonId:season,status:"ACTIVE",team:{tenantId:tenant,isActive:true,tenant:{status:"ACTIVE"}}},
        select:{id:true,orgUnits:{select:seasonPlacementSelect}}
      });
      const unit=await tx.orgUnit.findFirst({where:{...activeRootedOrgUnitWhere(tenant),id:orgUnitId},select:{id:true}});
      if(!rawTeam||!unit)throw Error("Zuordnung prüfen");
      const team=scopedSeasonPlacements(tenant,rawTeam.orgUnits);
      if(team.ownershipConflict)throw Error("Zuordnung prüfen");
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
        if(!current||!await tx.orgUnit.findFirst({where:{...activeRootedOrgUnitWhere(tenant),id:current.orgUnitId},select:{id:true}}))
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
  }catch{
    revalidatePath("/dashboard/org-units");
    return {ok:false};
  }
  revalidatePath("/dashboard/org-units");
  return {ok:true};
}

export function SeasonAssignments({tenant,actor,season,teams,units,children}:{
  children?:ReactNode;
  tenant:string;actor:string;season:string;teams:EditorTeam[];units:EditorUnit[];
}) {
  return <TeamEditor key={JSON.stringify([tenant,actor,season])} teams={teams} units={units}
    historyAction={assignmentHistory.bind(null,tenant,actor,season)}
    saveAction={save.bind(null,tenant,actor,season)}>{children}</TeamEditor>;
}
