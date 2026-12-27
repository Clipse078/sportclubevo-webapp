"use server";

import { revalidatePath } from "next/cache";
import { requireActiveTenantId } from "@/lib/tenants/active-tenant";
import { prisma } from "@/lib/db/prisma";
import { assignmentFunctionKey,isPersonFunctionKey } from "@/lib/people/functions";
import { reviewerLabels } from "../reviewer-labels";
import { staffAccess } from "./website-review";
import { activeRootedOrgUnitWhere } from "./active-unit-tree";
import type { Prisma } from "@prisma/client";

type Scope={tenantId:string;actor:string;unitId:string};
const id=(value:unknown):value is string=>typeof value==="string" && /^[\w-]{1,110}$/.test(value);
async function authorised(scope:Scope, tx?:Pick<Prisma.TransactionClient,"user">){
  return Boolean(scope&&id(scope.tenantId)&&id(scope.actor)&&id(scope.unitId)&&
    await requireActiveTenantId()===scope.tenantId && await staffAccess(scope.tenantId,tx)===scope.actor);
}
function activeUnit({tenantId,unitId}:Scope){
  return {id:unitId,...activeRootedOrgUnitWhere(tenantId)};
}
function unitLevel({tenantId,unitId}:Scope) {
  return {tenantId,orgUnitId:unitId,teamId:null,seasonId:null,status:"ACTIVE" as const};
}

// Limit this panel to unit-level functions. Never mutate team or season entries,
// governance memberships, sign-in permissions or website visibility.
export async function unitStaff(scope:Scope,ended=false){
  if(typeof ended!=="boolean"||!await authorised(scope))return null;
  const rows=await prisma.personAssignment.findMany({
    where:{...unitLevel(scope),status:ended?"INACTIVE":"ACTIVE",orgUnit:activeUnit(scope),person:{tenantId:scope.tenantId,isActive:true}},
    select:{id:true,personId:true,functionKey:true,updatedAt:true,person:{select:{firstName:true,lastName:true}}},
    orderBy:[{person:{lastName:"asc"}},{id:"asc"}]
  });
  if(!await authorised(scope)||!await prisma.orgUnit.findFirst({where:activeUnit(scope),select:{id:true}}))return null;
  // One person may hold several functions. Label identities, never individual roles.
  const names=new Map(rows.map(r=>[r.personId,r.person.firstName+" "+r.person.lastName]));
  const labels=new Map(reviewerLabels(Array.from(names,([id,name])=>({id,name})),"Person")
    .map(r=>[r.id,r.name]));
  return rows.map(x=>({id:x.id,name:labels.get(x.personId)!,key:x.functionKey,version:x.updatedAt.toISOString()}));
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
  if(!await prisma.orgUnit.findFirst({where:activeUnit(scope),select:{id:true}})||!await authorised(scope))return [];
  return reviewerLabels(people.map(p=>({id:p.id,name:p.firstName+" "+p.lastName})),"Person");
}

export async function saveStaff(scope:Scope,data:FormData){
  if(!await authorised(scope))return "Kein Zugriff. Bitte neu laden.";
  for(const key of ["assignment","version","person","function","custom"]){
    const values=data.getAll(key);
    if(values.length>1||values.some(v=>typeof v!=="string"||v.includes("\0")))return "Eingaben prüfen.";
  }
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
      if(!await authorised(scope,tx)||!await tx.orgUnit.findFirst({where:activeUnit(scope),select:{id:true}}))return conflict;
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

// Change only a single seasonless organisational label. Memberships and
// account privileges have their own lifecycle and must not change here.
export async function setStaffStatus(scope:Scope,assignment:string,version:string,intent:"end"|"restore"){
  if(!await authorised(scope))return "Kein Zugriff. Bitte neu laden.";
  if(!id(assignment)||typeof version!=="string"||version.length>40||
     (intent!=="end"&&intent!=="restore"))return "Zuordnung prüfen.";
  const {tenantId,unitId,actor}=scope;
  const conflict="Zuordnung geändert oder bereits vorhanden. Bitte neu laden.";
  const restore=intent==="restore";
  try{
    const changed=await prisma.$transaction(async tx=>{
      if(!await authorised(scope,tx))return false;
      const match={
        ...unitLevel(scope),id:assignment,status:restore?"INACTIVE" as const:"ACTIVE" as const,
        orgUnit:activeUnit(scope),person:{tenantId,isActive:true}
      };
      const row=await tx.personAssignment.findFirst({
        where:match,select:{personId:true,functionKey:true,updatedAt:true}
      });
      if(!row||row.updatedAt.toISOString()!==version)return false;
      if(restore&&await tx.personAssignment.findFirst({
        where:{...unitLevel(scope),personId:row.personId,functionKey:row.functionKey},select:{id:true}
      }))return false;
      const result=await tx.personAssignment.updateMany({
        where:{...match,updatedAt:row.updatedAt,personId:row.personId,functionKey:row.functionKey},
        data:{status:restore?"ACTIVE":"INACTIVE"}
      });
      if(result.count!==1)return false;
      await tx.auditLog.create({data:{tenantId,actorUserId:actor,moduleKey:"org",
        entityType:"PersonAssignment",entityId:assignment,action:restore?"org.function.restore":"org.function.end",
        metadataJson:{orgUnitId:unitId}}});
      return true;
    },{isolationLevel:"Serializable"});
    if(!changed)return conflict;
  }catch{return "Änderung nicht gespeichert. Stand neu laden und erneut prüfen."}
  revalidatePath("/dashboard/org-units");
  return "";
}
