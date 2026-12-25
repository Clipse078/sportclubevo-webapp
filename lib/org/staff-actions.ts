"use server";

import { revalidatePath } from "next/cache";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { assignmentFunctionKey,isPersonFunctionKey } from "@/lib/people/functions";
import { staffAccess } from "./website-review";

type Scope={tenantId:string;actor:string;unitId:string};
const id=(value:unknown):value is string=>typeof value==="string" && /^[\w-]{1,110}$/.test(value);
async function authorised(scope:Scope){
  return Boolean(scope&&id(scope.tenantId)&&id(scope.actor)&&id(scope.unitId)&&
    await requireActiveTenantId()===scope.tenantId && await staffAccess(scope.tenantId)===scope.actor);
}
function activeUnit({tenantId,unitId}:Scope){
  return {id:unitId,tenantId,status:"ACTIVE" as const,archivedAt:null};
}
function unitLevel({tenantId,unitId}:Scope) {
  return {tenantId,orgUnitId:unitId,teamId:null,seasonId:null,status:"ACTIVE" as const};
}

// Limit this panel to unit-level functions. Never mutate team or season entries,
// governance memberships, sign-in permissions or website visibility.
export async function unitStaff(scope:Scope){
  if(!await authorised(scope))return null;
  const rows=await prisma.personAssignment.findMany({
    where:{...unitLevel(scope),orgUnit:activeUnit(scope),person:{tenantId:scope.tenantId,isActive:true}},
    select:{id:true,functionKey:true,updatedAt:true,person:{select:{firstName:true,lastName:true}}},
    orderBy:[{person:{lastName:"asc"}},{id:"asc"}]
  });
  return rows.map(x=>({id:x.id,name:x.person.firstName+" "+x.person.lastName,key:x.functionKey,version:x.updatedAt.toISOString()}));
}

export async function searchStaff(scope:Scope,term:string) {
  if(!await authorised(scope) || typeof term!=="string" || term.trim().length<2 ||
    term.length>60 || /[%_\\\u0000-\u001f]/.test(term))return [];
  if(!await prisma.orgUnit.findFirst({where:activeUnit(scope),select:{id:true}}))return [];
  const people=await prisma.person.findMany({
    where:{tenantId:scope.tenantId,isActive:true,AND:term.trim().split(/\s+/).map(word=>({
      OR:[{firstName:{contains:word,mode:"insensitive" as const}},{lastName:{contains:word,mode:"insensitive" as const}}]
    }))},
    orderBy:[{lastName:"asc"},{firstName:"asc"},{id:"asc"}],
    select:{id:true,firstName:true,lastName:true},take:15
  });
  return people.map(p=>({id:p.id,name:p.firstName+" "+p.lastName}));
}

export async function saveStaff(scope:Scope,data:FormData){
  if(!await authorised(scope))return "Kein Zugriff. Bitte neu laden.";
  const key=data.get("function");
  if(typeof key!=="string"||!isPersonFunctionKey(key))return "Funktion wählen.";
  const functionKey=assignmentFunctionKey(key,data.get("custom"));
  if(!functionKey)return "Funktionsbezeichnung prüfen.";
  const existing=data.get("assignment"),selected=data.get("person");
  const conflict="Zuordnung geändert oder bereits vorhanden. Bitte neu laden.";
  if(existing!==null && !id(existing))return "Zuordnung prüfen.";
  if(existing!==null && selected!==null)return "Zuordnung prüfen.";
  if(existing===null && !id(selected))return "Person wählen.";
  const {tenantId,actor,unitId}=scope;
  try {
    const error=await prisma.$transaction(async tx=>{
      if(!await tx.orgUnit.findFirst({where:activeUnit(scope),select:{id:true}}))return conflict;
      const target=unitLevel(scope);
      const old=existing?await tx.personAssignment.findFirst({
        where:{...target,id:existing},select:{personId:true,functionKey:true,updatedAt:true}
      }):null;
      if(existing&&(!old||old.updatedAt.toISOString()!==data.get("version")))return conflict;
      const personId=old?.personId??selected;
      if(!id(personId)||!await tx.person.findFirst({where:{id:personId,tenantId,isActive:true},select:{id:true}}))return conflict;
      if(await tx.personAssignment.findFirst({where:{...target,personId,functionKey},select:{id:true}}))return conflict;
      let entityId:string;
      if(old && existing){
        const result=await tx.personAssignment.updateMany({
          where:{...target,id:existing,personId,updatedAt:old.updatedAt},data:{functionKey}
        });
        if(result.count!==1)return conflict;
        entityId=existing;
      }else{
        const row=await tx.personAssignment.create({data:{...target,personId,functionKey},select:{id:true}});
        entityId=row.id;
      }
      await tx.auditLog.create({data:{tenantId,actorUserId:actor,moduleKey:"org",entityType:"PersonAssignment",
        entityId,action:old?"org.function.update":"org.function.add",metadataJson:{orgUnitId:unitId}}});
      return "";
    },{isolationLevel:"Serializable"});
    if(error)return error;
  }catch{return "Änderung nicht gespeichert. Stand neu laden und erneut prüfen."}
  revalidatePath("/dashboard/org-units");
  return "";
}
