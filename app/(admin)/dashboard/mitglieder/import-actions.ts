"use server";
import {revalidatePath} from "next/cache";
import {runMemberImport} from "@/lib/people/member-import-service";

export async function checkMembers(tenant:string,rows:string,digest:string){
 const result=await runMemberImport(tenant,rows,digest);
 if(result.done)for(const path of ["/dashboard/persons","/dashboard/teams","/dashboard/mitglieder"])revalidatePath(path);
 return result;
}
