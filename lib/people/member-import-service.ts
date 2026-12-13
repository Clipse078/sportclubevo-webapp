import {createHash,randomUUID} from "node:crypto";
import {prisma} from "@/lib/db/prisma";
import {getActiveTenant} from "@/lib/tenants/active-tenant";
import {resolveRequestAnyPermission} from "@/lib/permissions/resolve-request-any-permission";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {localDay} from "@/lib/finance/finance-season";
import {fields,planMembers} from "./member-import";
import type {Prisma} from "@prisma/client";

export async function importAccess(){
 const tenant=await getActiveTenant();
 if(!tenant)return null;
 const checks=await Promise.all([P.USERS_MANAGE_MEMBERSHIPS,P.PEOPLE_VIEW,P.PEOPLE_MANAGE,P.PEOPLE_CONTACT_VIEW,P.PEOPLE_CONTACT_MANAGE,P.TEAMS_MANAGE].map(p=>resolveRequestAnyPermission([p],tenant.id)));
 const auth=checks[0];
 if(auth.kind!=="granted"||checks.some(x=>x.kind!=="granted")||auth.session.user.isImpersonating||auth.session.user.activeTenantId!==tenant.id)return null;
 return {tenantId:tenant.id,actorUserId:auth.session.user.id,today:localDay(new Date(),tenant.timezone)};
}
export async function availableTeams(db:Prisma.TransactionClient,tenantId:string){
 return db.teamSeason.findMany({where:{team:{tenantId,isActive:true},season:{isActive:true},status:"ACTIVE"},
 select:{id:true,displayName:true,team:{select:{name:true,ageGroup:true}},season:{select:{name:true,startDate:true}}},orderBy:[{displayName:"asc"},{id:"asc"}]});
}
export type Review={issueCount:number;unassigned:number;distribution:{name:string;count:number}[];issues:{row:number;reason:string}[];count:number;links:number;digest:string;done:boolean};
export async function runMemberImport(tenantId:string,raw:string,confirmation:string):Promise<Review>{
 if(confirmation && process.env.VERCEL_ENV==="preview")throw Error("Preview is read-only");
 const access=await importAccess();
 if(!access||access.tenantId!==tenantId||typeof raw!=="string"||Buffer.byteLength(raw)>750000)throw Error("Invalid import");
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||!rows.length||rows.length>2000||rows.some(r=>!Array.isArray(r)||r.length!==fields.length||r.some(v=>typeof v!=="string"||v.length>180||v.includes("\0"))))throw Error("Invalid rows");
 return prisma.$transaction(async tx=>{
   const teams=await availableTeams(tx,tenantId);
   const existing=await tx.person.findMany({where:{tenantId},select:{firstName:true,lastName:true,email:true}});
   const numbers=await tx.personMembership.findMany({where:{tenantId,memberNumber:{not:null}},select:{memberNumber:true}});
   const {issues,people}=planMembers(rows.map(row=>row.map((v:string)=>v.trim())),teams.map(t=>({...t.team,id:t.id,displayName:t.displayName,startDate:t.season.startDate})),existing,numbers.map(n=>n.memberNumber??""),access.today);
   const links=people.reduce((n,p)=>n+p.squad.length,0);
   const digest=createHash("sha256").update(JSON.stringify([access,people,teams])).digest("hex");
   const counts=new Map<string,number>();
   for(const person of people)for(const id of person.squad)counts.set(id,(counts.get(id)??0)+1);
   const distribution=teams.filter(t=>counts.has(t.id)).map(t=>({name:t.displayName+" · "+t.season.name,count:counts.get(t.id)!}));
   const review={issueCount:issues.length,distribution,unassigned:people.filter(p=>!p.squad.length).length,issues:issues.slice(0,100),count:people.length,links,digest,done:false};
   if(issues.length||!confirmation)return review;
   if(digest!==confirmation)throw Error("Stale review");
   const records=people.map(p=>({...p,id:randomUUID()}));
   await tx.person.createMany({data:records.map(r=>({...r.person,tenantId,id:r.id}))});
   await tx.personMembership.createMany({data:records.map(r=>({...r.membership,startsAt:r.membership.startsAt!,personId:r.id,tenantId}))});
   if(links)await tx.playerSquadMember.createMany({data:records.flatMap(r=>r.squad.map(teamSeasonId=>({teamSeasonId,personId:r.id,isWebsiteVisible:false})))});
   await tx.auditLog.create({data:{tenantId,actorUserId:access.actorUserId,moduleKey:"people",entityType:"MemberImport",entityId:randomUUID(),action:"members.import",metadataJson:{count:records.length,links}}});
   return {...review,done:true};
 },{isolationLevel:"Serializable",timeout:30000});
}
