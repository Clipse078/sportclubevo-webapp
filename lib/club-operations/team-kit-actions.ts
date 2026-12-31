"use server";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority, concurrentOperation } from "./mutation-authority";
import { activeCustodySeasons } from "./season-custody";
import { inventoryNotices, operationFailure } from "./operation-feedback";
import { teamKitRow, withKitTarget, type TeamKitRow } from "./team-kit";
import type { Inventory } from "./inventory";
const path="/vereinsleitung/material";
const idPattern=/^[\w-]{1,110}$/;
const scope={material:true,teams:true};
type Row={id:string;revision:number;body:Inventory};
export async function readTeamKit(tenant:string,actor:string,team:string,season:string):Promise<TeamKitRow[]|null>{
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||!ctx.teams||![team,season].every(v=>typeof v==="string"&&idPattern.test(v))||!await currentOperationAuthority(prisma,tenant,actor,scope))return null;
  if(!(await activeCustodySeasons(prisma,tenant,team)).some(s=>s.id===season))return null;
  const rows=await prisma.$queryRaw<Row[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation" WHERE tenant=${tenant} AND kind='stock' ORDER BY id,revision DESC) latest WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb) AND COALESCE(body->>'trackingMode','quantity')<>'consumable' LIMIT 1001`;
  if(rows.length>1000)return null;
  let result:TeamKitRow[];
  try{result=rows.map(r=>({id:r.id,revision:r.revision,title:[r.body.title,r.body.variant,r.body.serialNumber].filter(Boolean).join(" "),...teamKitRow(r.body,team,season)}));}catch{return null;}
  const end=await inventoryContext();
  if(end.t!==tenant||end.user!==actor||!end.teams||!await currentOperationAuthority(prisma,tenant,actor,scope)||!(await activeCustodySeasons(prisma,tenant,team)).some(s=>s.id===season))return null;
  return result.sort((a,b)=>a.title.localeCompare(b.title,"de"));
}
export async function saveTeamKit(tenant:string,actor:string,team:string,season:string,data:FormData){
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||!ctx.teams||![team,season].every(v=>typeof v==="string"&&idPattern.test(v)))notFound();
  const href=path+"?"+new URLSearchParams({sicht:"teams",team,saison:season});
  const fail=(msg:keyof typeof inventoryNotices)=>operationFailure(data,inventoryNotices,msg,href+"&notice="+msg+"#kit-targets");
  for(const key of ["article","revision","operation","minimum","target"]){const fields=data.getAll(key);if(fields.length>1||fields.some(v=>typeof v!=="string"||v.includes("\0")))return fail("kit");}
  const val=(key:string)=>String(data.get(key)??"");
  const article=val("article"),rev=Number(val("revision")),op=val("operation");
  if(!idPattern.test(article)||!/^\d{1,10}$/.test(val("revision"))||!Number.isSafeInteger(rev)||rev<1||!["save","remove"].includes(op))return fail("kit");
  if(op==="save"&&(!/^\d{1,7}$/.test(val("minimum"))||!/^\d{1,7}$/.test(val("target"))))return fail("kit");
  let result:number;
  try{
    result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,tenant,actor,scope))notFound();
      if(!(await activeCustodySeasons(tx,tenant,team)).some(s=>s.id===season))return -1;
      const [row]=await tx.$queryRaw<Row[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenant} AND kind='stock' AND id=${article} ORDER BY revision DESC LIMIT 1`;
      if(!row||row.body.sample||row.body.archived)return -1;
      if(row.revision!==rev)return 0;
      let next:Inventory;
      try{next=withKitTarget(row.body,season,op==="remove"?null:{minimum:Number(val("minimum")),target:Number(val("target"))});}catch{return -1;}
      return tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenant},${article},'stock',${rev+1},${JSON.stringify(next)}::jsonb,${actor},${op==="remove"?"Kit-Ziel entfernt":"Kit-Ziel gespeichert"}) ON CONFLICT DO NOTHING`;
    },{isolationLevel:"Serializable"});
  }catch(error){if(concurrentOperation(error))return fail("stale");throw error;}
  if(result===-1)return fail("kit");
  if(!result)return fail("stale");
  revalidatePath(path);redirect(href+"&notice=kitSaved#kit-targets");
}
