"use server";
import {notFound,redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {prisma} from "@/lib/db/prisma";
import {inventoryContext} from "./access";
import {currentOperationAuthority,concurrentOperation} from "./mutation-authority";
import {inventoryNotices,operationFailure} from "./operation-feedback";
import {withOrderRule} from "./order-rule";
import type {Inventory} from "./inventory";
const path="/vereinsleitung/material";
export async function saveOrderRule(tenant:string,actor:string,id:string,revision:number,data:FormData){
  const ctx=await inventoryContext();
  if(ctx.t!==tenant||ctx.user!==actor||!ctx.teams||typeof id!=="string"||!/^[-\w]{1,110}$/.test(id)||!Number.isSafeInteger(revision)||revision<1)notFound();
  const href=path+"?item="+encodeURIComponent(id);
  const fail=(code:keyof typeof inventoryNotices)=>operationFailure(data,inventoryNotices,code,href+"&notice="+code+"#order-rule");
  for(const key of ["catalogVisible","catalogLimit"])if(data.getAll(key).length>1||data.getAll(key).some(v=>typeof v!=="string"||v.includes("\0")))return fail("orderRule");
  const visible=data.get("catalogVisible"),raw=data.get("catalogLimit");
  if(visible!=="enabled"&&visible!=="disabled")return fail("orderRule");
  if(visible==="enabled"&&(typeof raw!=="string"||!/^\d{1,4}$/.test(raw))||visible==="disabled"&&raw!==null)return fail("orderRule");
  let result:number;
  try{result=await prisma.$transaction(async tx=>{
    if(!await currentOperationAuthority(tx,tenant,actor,{material:true,teams:true}))notFound();
    const [row]=await tx.$queryRaw<{body:Inventory;revision:number}[]>`SELECT body,revision FROM "ClubOperation" WHERE tenant=${tenant} AND kind='stock' AND id=${id} ORDER BY revision DESC LIMIT 1`;
    if(!row||row.revision!==revision)return 0;
    let next;try{next=withOrderRule(row.body,visible==="enabled",visible==="enabled"?Number(raw):null)}catch{return -1;}
    return tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenant},${id},'stock',${revision+1},${JSON.stringify(next)}::jsonb,${actor},${visible==="enabled"?"Trainerkatalog veröffentlicht":"Trainerkatalog deaktiviert"}) ON CONFLICT DO NOTHING`;
  },{isolationLevel:"Serializable"})}catch(error){if(concurrentOperation(error))return fail("stale");throw error;}
  if(result===-1)return fail("orderRule");
  if(!result)return fail("stale");
  revalidatePath(path);redirect(href+"&notice=orderRuleSaved#order-rule");
}
