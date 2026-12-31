"use server";
import {prisma} from "@/lib/db/prisma";
import type {Prisma} from "@prisma/client";
import {notFound,redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {currentTrainerAllocationWhere} from "@/lib/teams/current-trainer-scope";
import {inventoryContext} from "./access";
import {currentOperationAuthority,concurrentOperation} from "./mutation-authority";
import {cartId,validOrderCart,type TeamOrderCart} from "./team-order-cart";
import {receiptDelta,receiptAllocated,receiptCapacity,attachReceiptEvidence,type StockRevision} from "./cart-receipt-evidence";
import {lineStock} from "./team-order-fulfilment";
import {operationFailure} from "./operation-feedback";
const path="/vereinsleitung/material";
const queue=path+"?sicht=teambedarf";
const id=/^[\w-]{1,110}$/;
const notices={stale:"Bedarf oder Wareneingang geändert. Keine Zuordnung gespeichert.",invalid:"Keine gültige, noch nicht zugeordnete Wareneingangsmenge."};
async function snapshot(tx:Prisma.TransactionClient,t:string,user:string,token:string,article:string){
  if(!await currentOperationAuthority(tx,t,user,{material:true,teams:true,people:true}))notFound();
  const [cart]=await tx.$queryRaw<{id:string;revision:number;body:TeamOrderCart}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${token} ORDER BY revision DESC LIMIT 1`;
  if(!cart||!validOrderCart(cart.body)||cart.body.cartState!=="reviewed")return null;
  const line=cart.body.lines.find(l=>l.id===article);
  if(!line?.reviewedShortage||!line.reviewedStockRevision)return null;
  const tenant=await tx.tenant.findUnique({where:{id:t},select:{key:true}});
  if(!tenant)return null;
  const trainers=await tx.trainerTeamMember.findMany({where:currentTrainerAllocationWhere({tenantId:t,tenantKey:tenant.key,userId:cart.body.orderOwner,teamId:cart.body.teamId,teamSeasonId:cart.body.teamSeasonId}),select:{id:true},take:2});
  if(trainers.length!==1)return null;
  const history=await tx.$queryRaw<StockRevision[]>`SELECT revision,body,action,changed FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id=${article} AND revision>=${line.reviewedStockRevision} ORDER BY revision LIMIT 101`;
  if(!history.length||history.length>100||history[0].revision!==line.reviewedStockRevision)return null;
  const last=history.at(-1)!;
  if(!lineStock(cart.body,line,{id:article,revision:last.revision,body:last.body}).eligible)return null;
  const cartRows=await tx.$queryRaw<{body:TeamOrderCart}[]>`SELECT body FROM (SELECT DISTINCT ON(id) id,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND EXISTS(SELECT 1 FROM jsonb_array_elements(body->'lines') l WHERE l->>'id'=${article} AND l ? 'receiptLinks') LIMIT 1001`;
  if(cartRows.length>1000||cartRows.some(r=>!validOrderCart(r.body)))return null;
  const carts=cartRows.map(r=>r.body);
  const choices=history.slice(1).flatMap((row,i)=>{
    const received=receiptDelta(history[i],row);
    if(!received)return [];
    const allocated=receiptAllocated(carts,article,row.revision),maximum=receiptCapacity(line,row.revision,received,allocated);
    return maximum>0?[{stockRevision:row.revision,changed:row.changed.toISOString(),received,allocated,maximum}]:[];
  });
  return {cart,line,choices};
}
export async function loadCartReceiptEvidence(t:string,user:string,token:string,article:string){
  const ctx=await inventoryContext();
  if(ctx.t!==t||ctx.user!==user||!ctx.teams||!ctx.people||!cartId.test(token)||!id.test(article))notFound();
  const result=await prisma.$transaction(tx=>snapshot(tx,t,user,token,article),{isolationLevel:"RepeatableRead"});
  const fresh=await inventoryContext();
  if(fresh.t!==t||fresh.user!==user||!fresh.teams||!fresh.people||!await currentOperationAuthority(prisma,t,user,{material:true,teams:true,people:true}))notFound();
  return result?{revision:result.cart.revision,title:result.line.title,planned:result.line.reviewedShortage,linked:(result.line.receiptLinks??[]).filter(l=>l.reviewStockRevision===result.line.reviewedStockRevision).reduce((n,l)=>n+l.quantity,0),choices:result.choices}:null;
}
export async function saveCartReceiptEvidence(t:string,user:string,token:string,article:string,cartRevision:number,stockRevision:number,data:FormData){
  const ctx=await inventoryContext();
  if(ctx.t!==t||ctx.user!==user||!ctx.teams||!ctx.people||!cartId.test(token)||!id.test(article))notFound();
  const href=queue+"&eingang="+encodeURIComponent(token)+"&artikel="+encodeURIComponent(article);
  const fail=(code:keyof typeof notices)=>operationFailure(data,notices,code,href+"&receiptNotice="+code);
  const raw=data.getAll("quantity");
  if(raw.length!==1||typeof raw[0]!=="string"||!/^[1-9]\d{0,6}$/.test(raw[0]))return fail("invalid");
  const quantity=Number(raw[0]);
  if(!Number.isSafeInteger(quantity)||quantity<1||!Number.isSafeInteger(cartRevision)||!Number.isSafeInteger(stockRevision))return fail("invalid");
  try{
    const result=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,t,user,{material:true,teams:true,people:true}))notFound();
      // Serialize claims against the same immutable receipt row as well as the
      // serializable cross-cart predicate; no new stock revision is created.
      const locked=await tx.$queryRaw<{revision:number}[]>`SELECT revision FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id=${article} AND revision=${stockRevision} FOR UPDATE`;
      if(locked.length!==1)return "stale" as const;
      const current=await snapshot(tx,t,user,token,article);
      if(!current||current.cart.revision!==cartRevision)return "stale" as const;
      const received=current.choices.find(c=>c.stockRevision===stockRevision);
      if(!received||quantity>received.maximum)return "stale" as const;
      let next:TeamOrderCart;
      try{next=attachReceiptEvidence(current.cart.body,article,stockRevision,quantity,received.received,received.allocated)}catch{return "invalid" as const;}
      const count=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${token},'request',${cartRevision+1},${JSON.stringify(next)}::jsonb,${user},'Team-Warenkorb: Wareneingang zugeordnet') ON CONFLICT DO NOTHING`;
      return count===1?"ok" as const:"stale" as const;
    },{isolationLevel:"Serializable"});
    if(result!=="ok")return fail(result);
  }catch(error){if(concurrentOperation(error))return fail("stale");throw error;}
  revalidatePath(path);redirect(href+"&receiptNotice=linked");
}
