"use server";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/db/prisma";
import {importAccess,runMemberImport} from "@/lib/people/member-import-service";
import {previewClubcornerUpload,inspectClubcornerUpload} from "@/lib/clubcorner/upload-preview";
import {loadClubcornerUploadSnapshot} from "@/lib/clubcorner/upload-snapshot";
import {readClubcornerUploadForm} from "@/lib/clubcorner/read-upload-form";
import {clubcornerActionError} from "@/lib/clubcorner/upload-action-error";
import {clubcornerExecutionPolicy} from "@/lib/clubcorner/execution-policy";
import {reviewClubcornerExecution} from "@/lib/clubcorner/review-execution";
import {persistClubcornerMemberGraph} from "@/lib/clubcorner/persist-member-graph";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {listClubcornerImportHistory} from "@/lib/clubcorner/import-history";
import {recoverClubcornerCommittedImport} from "@/lib/clubcorner/import-recovery";
import {readClubcornerHeldRecords} from "@/lib/clubcorner/held-records";
import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {PERMISSIONS} from "@/lib/permissions/permissions";

export async function checkMembers(tenant:string,rows:string,digest:string){
 const result=await runMemberImport(tenant,rows,digest);
 if(result.done)for(const path of ["/dashboard/persons","/dashboard/teams","/dashboard/mitglieder"])revalidatePath(path);
 return result;
}
/** Always read-only; execution is a separate digest-bound action. */
export async function checkClubcorner(tenantId:string,data:FormData,page=1){
 try{
  const result=await previewClubcornerUpload(tenantId,()=>readClubcornerUploadForm(data),page,{authorize:importAccess,loadSnapshot:tenant=>loadClubcornerUploadSnapshot(prisma,tenant)});
  return {ok:true as const,result:{...result,executionAvailable:clubcornerExecutionPolicy(process.env,tenantId).enabled}};
 }catch(error){return clubcornerActionError(error);}
}
/** Read-only without confirmation; writes require an exact environment/source binding. */
export async function confirmClubcorner(tenantId:string,data:FormData,confirmation=""){
 try{
  const result=await reviewClubcornerExecution(tenantId,()=>readClubcornerUploadForm(data),confirmation,{
   authorize:async()=>{
    const access=await importAccess();if(!access)return null;
    const [view,manage]=await Promise.all([PERMISSIONS.ORG_VIEW,PERMISSIONS.ORG_MANAGE].map(permission=>resolveRequestAnyPermission([permission],access.tenantId)));
    return view.kind==="granted"&&manage.kind==="granted"?access:null;
   },
   policy:id=>clubcornerExecutionPolicy(process.env,id),inspect:inspectClubcornerUpload,
   loadSnapshot:tenant=>loadClubcornerUploadSnapshot(prisma,tenant),
   persist:(context,graph,digest)=>persistClubcornerMemberGraph(prisma,context,graph,digest),
   recover:(context,fingerprint,digest)=>recoverClubcornerCommittedImport(prisma,context,fingerprint,digest),
  });
  if(result.committed){
   // Preserve the shared subtree and both relocated page refresh scopes.
   revalidatePath("/dashboard","layout");
   revalidatePath("/dashboard");
   revalidatePath("/dashboard/finance/budget");
  }
  return {ok:true as const,result};
 }catch(error){return clubcornerActionError(error);}
}

/** Completed graph runs only. Counts contain no source rows or contact values. */
export async function readClubcornerHistory(tenantId:string,before?:string){
 const access=await importAccess();if(!access||access.tenantId!==tenantId)return {ok:false as const};
 const audit=await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_AUDIT_VIEW],access.tenantId);
 if(audit.kind!=="granted")return {ok:false as const};
 const tenant=await getActiveTenant();if(!tenant||tenant.id!==access.tenantId)return {ok:false as const};
 try{return {ok:true as const,available:true as const,timezone:tenant.timezone,...await listClubcornerImportHistory(prisma,access.tenantId,before)};}
 catch(error){
  if(error&&typeof error==="object"&&"code" in error&&error.code==="P2021")return {ok:true as const,available:false as const,timezone:tenant.timezone,entries:[],nextBefore:null};
  return {ok:false as const};
 }
}

export async function readClubcornerImportHolds(tenantId:string,runId:string,page=1){
 const access=await importAccess();if(!access||access.tenantId!==tenantId)return {ok:false as const};
 const audit=await resolveRequestAnyPermission([PERMISSIONS.PEOPLE_AUDIT_VIEW],access.tenantId);
 if(audit.kind!=="granted")return {ok:false as const};
 try{return {ok:true as const,result:await readClubcornerHeldRecords(prisma,access.tenantId,runId,page)};}
 catch{return {ok:false as const};}
}
