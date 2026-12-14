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
