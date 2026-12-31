"use server";
import {randomUUID} from "node:crypto";
import {notFound,redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/db/prisma";
import {currentTrainerAllocationWhere} from "@/lib/teams/current-trainer-scope";
import {inventoryContext} from "./access";
import {currentOperationAuthority,concurrentOperation} from "./mutation-authority";
import {operationFailure} from "./operation-feedback";
import {cartId,validOrderCart,type TeamOrderCart} from "./team-order-cart";
import {bookCartLine,reviewCartShortage} from "./team-order-fulfilment";
import type {Inventory} from "./inventory";
const path="/vereinsleitung/material";
const reviewPath=path+"?sicht=teambedarf";
const notices={stale:"Bedarf, Bestand oder Zuständigkeit geändert. Es wurde nichts gebucht.",invalid:"Menge, Rückgabefrist und aktuelle Team-Zuständigkeit prüfen. Es wurde nichts gebucht."};
const identifier=/^[-\w]{1,110}$/;
class Collision extends Error {}
export async function fulfilTeamOrderLine(t:string,user:string,token:string,cartRevision:number,article:string,stockRevision:number,person:string,data:FormData){
  const ctx=await inventoryContext();
  if(ctx.t!==t||ctx.user!==user||!ctx.teams||!ctx.people)notFound();
  const fail=(code:keyof typeof notices)=>operationFailure(data,notices,code,reviewPath+"&cartNotice="+code);
  const quantity=Number(data.get("quantity")),due=data.get("due");
  if(!cartId.test(token)||!identifier.test(article)||!identifier.test(person)||!Number.isSafeInteger(cartRevision)||cartRevision<1||!Number.isSafeInteger(stockRevision)||stockRevision<1||!Number.isSafeInteger(quantity)||quantity<1||typeof due!=="string")return fail("invalid");
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,t,user,{material:true,teams:true,people:true}))notFound();
      const [req]=await tx.$queryRaw<{revision:number;body:TeamOrderCart}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${t} AND id=${token} AND kind='request' ORDER BY revision DESC LIMIT 1`;
      const [stock]=await tx.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND id=${article} AND kind='stock' ORDER BY revision DESC LIMIT 1`;
      if(!req||req.revision!==cartRevision||!validOrderCart(req.body)||!stock||stock.revision!==stockRevision)return "stale" as const;
      const tenant=await tx.tenant.findUnique({where:{id:t},select:{key:true}});
      if(!tenant)return "stale" as const;
      const candidates=await tx.trainerTeamMember.findMany({where:currentTrainerAllocationWhere({tenantId:t,tenantKey:tenant.key,userId:req.body.orderOwner,teamId:req.body.teamId,teamSeasonId:req.body.teamSeasonId}),select:{personId:true},take:2});
      if(candidates.length!==1||candidates[0].personId!==person)return "stale" as const;
      let next;
      try{next=bookCartLine(req.body,stock,quantity,due,ctx.today,{id:randomUUID(),teamSeasonId:req.body.teamSeasonId,personId:person});}catch{return "invalid" as const;}
      const a=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${article},'stock',${stockRevision+1},${JSON.stringify({...next.stock,batchId:token})}::jsonb,${user},'Team-Warenkorb: Lagerausgabe') ON CONFLICT DO NOTHING`;
      const b=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${token},'request',${cartRevision+1},${JSON.stringify(next.cart)}::jsonb,${user},'Team-Warenkorb: Lagerausgabe') ON CONFLICT DO NOTHING`;
      if(a!==1||b!==1)throw new Collision();
      return "ok" as const;
    },{isolationLevel:"Serializable"});
    if(result!=="ok")return fail(result);
  }catch(error){if(error instanceof Collision||concurrentOperation(error))return fail("stale");throw error;}
  revalidatePath(path);
  redirect(reviewPath+"&cartNotice=issued");
}

export async function confirmTeamOrderShortage(t:string,user:string,token:string,cartRevision:number,article:string,stockRevision:number,person:string,data:FormData){
  const ctx=await inventoryContext();
  if(ctx.t!==t||ctx.user!==user||!ctx.teams||!ctx.people)notFound();
  const fail=(code:keyof typeof notices)=>operationFailure(data,notices,code,reviewPath+"&cartNotice="+code);
  if(!cartId.test(token)||!identifier.test(article)||!identifier.test(person)||!Number.isSafeInteger(cartRevision)||cartRevision<1||!Number.isSafeInteger(stockRevision)||stockRevision<1)return fail("invalid");
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,t,user,{material:true,teams:true,people:true}))notFound();
      const [req]=await tx.$queryRaw<{revision:number;body:TeamOrderCart}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${t} AND id=${token} AND kind='request' ORDER BY revision DESC LIMIT 1`;
      const [stock]=await tx.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND id=${article} AND kind='stock' ORDER BY revision DESC LIMIT 1`;
      if(!req||req.revision!==cartRevision||!validOrderCart(req.body)||!stock||stock.revision!==stockRevision)return "stale" as const;
      const tenant=await tx.tenant.findUnique({where:{id:t},select:{key:true}});
      if(!tenant)return "stale" as const;
      const candidates=await tx.trainerTeamMember.findMany({where:currentTrainerAllocationWhere({tenantId:t,tenantKey:tenant.key,userId:req.body.orderOwner,teamId:req.body.teamId,teamSeasonId:req.body.teamSeasonId}),select:{personId:true},take:2});
      if(candidates.length!==1||candidates[0].personId!==person)return "stale" as const;
      let next;
      try{next=reviewCartShortage(req.body,stock)}catch{return "invalid" as const;}
      const changed=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${token},'request',${cartRevision+1},${JSON.stringify(next)}::jsonb,${user},'Team-Warenkorb: Fehlmenge geprüft') ON CONFLICT DO NOTHING`;
      if(changed!==1)throw new Collision();
      return "ok" as const;
    },{isolationLevel:"Serializable"});
    if(result!=="ok")return fail(result);
  }catch(error){if(error instanceof Collision||concurrentOperation(error))return fail("stale");throw error;}
  revalidatePath(path);
  redirect(reviewPath+"&cartNotice=shortage");
}
