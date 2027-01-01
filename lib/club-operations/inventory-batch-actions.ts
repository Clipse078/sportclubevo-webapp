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
import { loans } from "./inventory";
import { assertTracking } from "./inventory-tracking";
import { BATCH_RESULT_LIMIT,holderKind,parseBatch,planBatch,type BatchArticle,type BatchSearch } from "./inventory-batch";
import { activeCustodySeasons,custodyDirectory } from "./season-custody";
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
export async function readStockBatch(tenant:string,actor:string,holder:string,issue:boolean,term:string,sourceSeason=""):Promise<BatchSearch>{
  const ctx=await inventoryContext(), scope=holderKind(holder);
  if(ctx.t!==tenant||ctx.user!==actor||!scope||!ctx[scope]||typeof issue!=="boolean"||
    typeof term!=="string"||term.length>100||/[\u0000-\u001f]/.test(term))return {ok:false};
  if(typeof sourceSeason!=="string"||sourceSeason&&(scope!=="teams"||issue||! /^[\w-]{1,110}$/.test(sourceSeason)))return {ok:false};
  const rights={material:true,[scope]:true,...(scope==="teams"&&ctx.people?{people:true}:{})};
  if(!await currentOperationAuthority(prisma,tenant,actor,rights)||!await holderExists(prisma,tenant,holder,issue)||sourceSeason&&!await sourceSeasonExists(prisma,tenant,holder.slice(5),sourceSeason))return {ok:false};
  try{
    const rowsRead=prisma.$queryRaw<BatchArticle[]>`
    SELECT id,revision,body FROM (
      SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${tenant} AND kind='stock'
      ORDER BY id,revision DESC
    ) latest
    WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb)
      AND position(lower(${term.trim()}) in lower(concat_ws(' ',body->>'title',body->>'variant',body->>'category',body->>'location',body->>'serialNumber')))>0
      AND (${issue} AND COALESCE(body->>'trackingMode','quantity')<>'consumable' AND (body#>>'{stock,total}')::numeric-(body#>>'{stock,repair}')::numeric >
        coalesce((SELECT sum(value::numeric) FROM jsonb_each_text(body#>'{stock,loans}')),0)+
        coalesce((SELECT sum(value::numeric) FROM jsonb_each_text(body#>'{stock,reservations}')),0)
        OR NOT ${issue} AND coalesce(((body#>'{stock,loans}')->>${holder})::numeric,0)>0)
    AND (${!sourceSeason} OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(body->'lots','[]'::jsonb)) AS lot
      WHERE lot->>'holder'=${holder} AND lot#>>'{custody,teamSeasonId}'=${sourceSeason}))
    ORDER BY body->>'title',id LIMIT ${BATCH_RESULT_LIMIT+1}`;
    // Both reads are tenant-scoped and start only after the same fresh authority
    // and holder checks above. The eligible destination does not depend on stock.
    const heldLots=(row:BatchArticle)=>loans(row.body).filter(l=>l.holder===holder&&(!sourceSeason||l.custody?.teamSeasonId===sourceSeason));
    const [{rows,visible,resolve},seasons]=await Promise.all([
      rowsRead.then(async rows=>{
        const visible=rows.slice(0,BATCH_RESULT_LIMIT);
        const matching=issue?[]:visible.flatMap(heldLots);
        const resolve=await custodyDirectory(prisma,tenant,matching,ctx.people);
        return {rows,visible,resolve};
      }),
      scope==="teams"&&ctx.people?activeCustodySeasons(prisma,tenant,holder.slice(5)):Promise.resolve([]),
    ]);
    // Keep the complete independent fresh authority, actor and holder recheck
    // after both reads. No stock, labels or season data escape a revoked scope.
    const end=await inventoryContext();
    if(end.t!==tenant||end.user!==actor||!end[scope]||end.people!==ctx.people||!await currentOperationAuthority(prisma,tenant,actor,rights)||!await holderExists(prisma,tenant,holder,issue)||sourceSeason&&!await sourceSeasonExists(prisma,tenant,holder.slice(5),sourceSeason))return {ok:false};
    const articles=visible.map(row=>{
      if(assertTracking(row.body)==="consumable")throw Error("Verbrauchsmaterial nicht ausleihbar");
      const held=issue?[]:heldLots(row);
      const legacy=held.filter(l=>!l.custody),dates=new Map<string,number>();
      for(const lot of legacy)dates.set(lot.due,(dates.get(lot.due)??0)+lot.quantity);
      const allocations=held.flatMap(l=>{const a=resolve(l);return a?[a]:[]});
      return {id:row.id,revision:row.revision,name:[row.body.title,row.body.variant,row.body.serialNumber,row.body.location].filter(Boolean).join(" · "),
        quantity:issue?available(row.body.stock):held.reduce((n,l)=>n+l.quantity,0),dates:[...dates.entries()].sort(([a],[b])=>a.localeCompare(b)),
        ...(allocations.length?{allocations,legacyQuantity:legacy.reduce((n,l)=>n+l.quantity,0)}:{})};
    });
    if(articles.some(a=>a.quantity<1))return {ok:false};
    return {ok:true,articles,more:rows.length>BATCH_RESULT_LIMIT,...(scope==="teams"?{seasons}:{})};
  }catch{return {ok:false}}
}
async function sourceSeasonExists(db:Db,tenant:string,team:string,season:string){
  return /^[\w-]{1,110}$/.test(season)&&!!await db.teamSeason.findFirst({where:{id:season,teamId:team,team:{tenantId:tenant}},select:{id:true}});
}
// Historical source seasons remain reconcilable, but the destination must be active.
export async function readTeamSeasonStockBatch(tenant:string,actor:string,team:string,sourceSeason:string,holder:string,issue:boolean,term:string):Promise<BatchSearch>{
  return sourceSeason&&holder==="team:"+team&&!issue?readStockBatch(tenant,actor,holder,false,term,sourceSeason):{ok:false};
}
export async function saveTeamSeasonStockBatch(tenant:string,actor:string,team:string,sourceSeason:string,data:FormData){
  if(typeof sourceSeason!=="string"||!sourceSeason||! /^[\w-]{1,110}$/.test(sourceSeason))notFound();
  return saveStockBatch(tenant,actor,data,team,sourceSeason);
}
class BatchConflict extends Error {}
export async function readTeamStockBatch(tenant:string,actor:string,team:string,holder:string,issue:boolean,term:string):Promise<BatchSearch>{
  return holder==="team:"+team?readStockBatch(tenant,actor,holder,issue,term):{ok:false};
}
export async function saveTeamStockBatch(tenant:string,actor:string,team:string,data:FormData){
  return saveStockBatch(tenant,actor,data,team);
}
export async function saveStockBatch(tenant:string,actor:string,data:FormData,teamContext?:string,sourceSeason=""){
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||typeof sourceSeason!=="string")notFound();
  const fail=(code:keyof typeof inventoryNotices)=>operationFailure(data,inventoryNotices,code,batchPath+(teamContext?"&team="+encodeURIComponent(teamContext):"")+(sourceSeason?"&saison="+encodeURIComponent(sourceSeason):"")+"&notice="+code+"#inventory");
  const input=parseBatch(data);
  if(!input)return fail("invalid");
  if(teamContext&&input.holder!=="team:"+teamContext)return fail("holder");
  const scope=holderKind(input.holder)!;
  if(!ctx[scope])notFound();
  if(sourceSeason&&(scope!=="teams"||input.rows.some(row=>row.action==="issue"||!row.allocation)))return fail("holder");
  const destination=scope==="teams"&&(input.rows[0].action==="issue"||input.rows[0].action==="handover");
  if(destination&&(!input.teamSeasonId||!input.custodian||!ctx.people))return fail("holder");
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,tenant,actor,{material:true,[scope]:true,...(destination?{people:true}:{})}))notFound();
      if(!await holderExists(tx,tenant,input.holder,destination||input.rows[0].action==="issue"))return "holder" as const;
      if(destination){
        const [season,person]=await Promise.all([
          tx.teamSeason.findFirst({where:{id:input.teamSeasonId!,teamId:input.holder.slice(5),team:{tenantId:tenant,isActive:true},status:"ACTIVE"},select:{id:true}}),
          tx.person.findFirst({where:{id:input.custodian!.slice(7),tenantId:tenant,isActive:true},select:{id:true}}),
        ]);if(!season||!person)return "holder" as const;
      }
      const articles=await tx.$queryRaw<BatchArticle[]>`
        SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation"
        WHERE tenant=${tenant} AND kind='stock' AND id IN (${Prisma.join([...new Set(input.rows.map(row=>row.id))])})
        ORDER BY id,revision DESC`;
      if(sourceSeason){
        if(!await sourceSeasonExists(tx,tenant,input.holder.slice(5),sourceSeason))return "holder" as const;
        const byId=new Map(articles.map(article=>[article.id,article]));
        try{
          if(input.rows.some(row=>{const article=byId.get(row.id);return !article||!loans(article.body).some(lot=>lot.holder===input.holder&&lot.custody?.id===row.allocation&&lot.custody?.teamSeasonId===sourceSeason)}))return "holder" as const;
        }catch{return "stock" as const;}
      }
      const plan=planBatch(input,articles,ctx.today,randomUUID);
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
  redirect(teamContext?path+"?"+new URLSearchParams({sicht:"teams",team:teamContext,...(sourceSeason?{saison:sourceSeason}:{}),notice:"batch"})+"#inventory":path+"?notice=batch#inventory");
}
