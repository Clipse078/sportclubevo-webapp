"use server";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { notFound,redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { inventoryContext } from "./access";
import { currentOperationAuthority,concurrentOperation } from "./mutation-authority";
import { inventoryNotices,operationFailure } from "./operation-feedback";
import { available } from "./workflows";
import { byBorrower } from "./inventory";
import { BATCH_RESULT_LIMIT,holderKind,parseBatch,planBatch,type BatchArticle,type BatchSearch } from "./inventory-batch";
import { lookupPeople } from "./lookup-people";

const path="/vereinsleitung/material";
const batchPath=path+"?batch=1";
type Db=Prisma.TransactionClient;
async function holderExists(db:Db,tenant:string,holder:string,activeOnly:boolean){
  const where={tenantId:tenant,...(activeOnly?{isActive:true}:{})};
  return holderKind(holder)==="people"?
    !!await db.person.findFirst({where:{...where,id:holder.slice(7)},select:{id:true}}):
    !!await db.team.findFirst({where:{...where,id:holder.slice(5)},select:{id:true}});
}
export async function findBatchHolders(tenant:string,actor:string,issue:boolean,term:string){
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||!ctx.people||typeof issue!=="boolean")return [];
  if(!await currentOperationAuthority(prisma,tenant,actor,{material:true,people:true}))return [];
  const rows=await lookupPeople(tenant,term,issue);
  const end=await inventoryContext();
  return end.t===tenant&&end.user===actor&&end.people&&await currentOperationAuthority(prisma,tenant,actor,{material:true,people:true})?rows:[];
}
export async function readStockBatch(tenant:string,actor:string,holder:string,issue:boolean,term:string):Promise<BatchSearch>{
  const ctx=await inventoryContext(), scope=holderKind(holder);
  if(ctx.t!==tenant||ctx.user!==actor||!scope||!ctx[scope]||typeof issue!=="boolean"||
    typeof term!=="string"||term.length>100||/[\u0000-\u001f]/.test(term))return {ok:false};
  const rights={material:true,[scope]:true};
  if(!await currentOperationAuthority(prisma,tenant,actor,rights)||!await holderExists(prisma,tenant,holder,issue))return {ok:false};
  try{
    const rows=await prisma.$queryRaw<BatchArticle[]>`
    SELECT id,revision,body FROM (
      SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${tenant} AND kind='stock'
      ORDER BY id,revision DESC
    ) latest
    WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb)
      AND position(lower(${term.trim()}) in lower(concat_ws(' ',body->>'title',body->>'variant',body->>'category',body->>'location')))>0
      AND (${issue} AND (body#>>'{stock,total}')::numeric-(body#>>'{stock,repair}')::numeric >
        coalesce((SELECT sum(value::numeric) FROM jsonb_each_text(body#>'{stock,loans}')),0)
        OR NOT ${issue} AND coalesce(((body#>'{stock,loans}')->>${holder})::numeric,0)>0)
    ORDER BY body->>'title',id LIMIT ${BATCH_RESULT_LIMIT+1}`;
    const end=await inventoryContext();
    if(end.t!==tenant||end.user!==actor||!end[scope]||!await currentOperationAuthority(prisma,tenant,actor,rights)||!await holderExists(prisma,tenant,holder,issue))return {ok:false};
    const articles=rows.slice(0,BATCH_RESULT_LIMIT).map(row=>{
      const loan=issue?undefined:byBorrower(row.body).find(entry=>entry.holder===holder);
      return {id:row.id,revision:row.revision,name:[row.body.title,row.body.variant,row.body.location].filter(Boolean).join(" · "),
        quantity:issue?available(row.body.stock):loan?.quantity??0,dates:loan?.dates??[]};
    });
    if(articles.some(a=>a.quantity<1))return {ok:false};
    return {ok:true,articles,more:rows.length>BATCH_RESULT_LIMIT};
  }catch{return {ok:false}}
}
class BatchConflict extends Error {}
export async function readTeamStockBatch(tenant:string,actor:string,team:string,holder:string,issue:boolean,term:string):Promise<BatchSearch>{
  return holder==="team:"+team?readStockBatch(tenant,actor,holder,issue,term):{ok:false};
}
export async function saveTeamStockBatch(tenant:string,actor:string,team:string,data:FormData){
  return saveStockBatch(tenant,actor,data,team);
}
export async function saveStockBatch(tenant:string,actor:string,data:FormData,teamContext?:string){
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor)notFound();
  const fail=(code:keyof typeof inventoryNotices)=>operationFailure(data,inventoryNotices,code,batchPath+(teamContext?"&team="+encodeURIComponent(teamContext):"")+"&notice="+code+"#inventory");
  const input=parseBatch(data);
  if(!input)return fail("invalid");
  if(teamContext&&input.holder!=="team:"+teamContext)return fail("holder");
  const scope=holderKind(input.holder)!;
  if(!ctx[scope])notFound();
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,tenant,actor,{material:true,[scope]:true}))notFound();
      if(!await holderExists(tx,tenant,input.holder,input.rows[0].action==="issue"))return "holder" as const;
      const articles=await tx.$queryRaw<BatchArticle[]>`
        SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation"
        WHERE tenant=${tenant} AND kind='stock' AND id IN (${Prisma.join([...new Set(input.rows.map(row=>row.id))])})
        ORDER BY id,revision DESC`;
      const plan=planBatch(input,articles,ctx.today);
      if(!plan.ok)return plan.reason;
      const batchId=randomUUID();
      const count=await tx.$executeRaw`
        INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
        VALUES ${Prisma.join(plan.entries.map(row=>Prisma.sql`(${tenant},${row.id},'stock',${row.revision},${JSON.stringify({...row.body,batchId})}::jsonb,${actor},${row.label})`))}
        ON CONFLICT DO NOTHING`;
      // A conflicting revision on even one item must roll back all inserts.
      if(count!==plan.entries.length)throw new BatchConflict();
      return "ok" as const;
    },{isolationLevel:"Serializable"});
    if(result!=="ok")return fail(result);
  }catch(error){
    if(error instanceof BatchConflict||concurrentOperation(error))return fail("stale");
    throw error;
  }
  revalidatePath(path);
  redirect(teamContext?path+"?"+new URLSearchParams({sicht:"teams",team:teamContext,notice:"batch"})+"#inventory":path+"?notice=batch#inventory");
}
