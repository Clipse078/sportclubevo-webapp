"use server";
import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS} from "@/lib/permissions/permissions";
import {prisma} from "@/lib/db/prisma";
import {readPersonImportContactSnapshots} from "@/lib/people/import-contact-queries";
export async function readPersonImportedContacts(personId:string){
 const tenant=await getActiveTenant();if(!tenant)return {ok:false as const};
 const permission=await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_CONTACT_VIEW],tenant.id);
 if(permission.kind!=="granted"||typeof personId!=="string"||!personId||personId.length>180)return {ok:false as const};
 try{return {ok:true as const,available:true as const,timezone:tenant.timezone,records:await readPersonImportContactSnapshots(prisma,tenant.id,personId)};}
 catch(error){
  if(error&&typeof error==="object"&&"code" in error&&error.code==="P2021")return {ok:true as const,available:false as const,timezone:tenant.timezone,records:[]};
  return {ok:false as const};
 }
}

export async function readGuardianSuggestions(personId:string){
 const response=await readPersonImportedContacts(personId);
 if(!response.ok||!response.available)return null;
 const seen=new Set<string>();
 return response.records.flatMap(record=>(record.contacts?.guardians??[]).flatMap(g=>{
  if(!g.name&&!g.email&&!g.phone)return [];
  const key=JSON.stringify([g.name,g.email,g.phone]);
  if(seen.has(key))return [];
  seen.add(key);
  return [{name:g.name,email:g.email,phone:g.phone,source:record.sourceLabel}];
 }));
}
