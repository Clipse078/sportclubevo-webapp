"use server";

import { inventoryNotices as notices, operationFailure } from "./operation-feedback";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import {available} from "./workflows";
import { book, stocktake, moves, onLoan, requiresReason, type Inventory } from "./inventory";

const path = "/vereinsleitung/material";
export async function findHolders(tenant:string, actor:string, term:string) {
  const ctx = await inventoryContext("forms");
  if(tenant!==ctx.t || actor!==ctx.user || !ctx.people || typeof term!=="string") return [];
  const query = term.trim();
  if(query.length<2 || query.length>60 || /[%_\\]/.test(query)) return [];
  const persons = await prisma.person.findMany({
    where:{tenantId:ctx.t,isActive:true,AND:query.split(/\s+/).slice(0,4).map(word=>({
      OR:[{firstName:{contains:word,mode:"insensitive" as const}},{lastName:{contains:word,mode:"insensitive" as const}}]
    }))},select:{id:true,firstName:true,lastName:true},orderBy:[{lastName:"asc"},{firstName:"asc"}],take:15
  });
  return persons.map(p=>({id:"person:"+p.id,name:p.firstName+" "+p.lastName}));
}

export async function saveInventory(tenant:string,actor:string,id:string,rev:number,data:FormData) {
  const ctx=await inventoryContext();
  const {t,user}=ctx;
  if(t!==tenant || user!==actor || typeof id!=="string" || !/^[\w-]{1,110}$/.test(id) || !Number.isSafeInteger(rev) || rev<0) notFound();
  const value=(key:string)=>String(data.get(key)??"").trim();
  const fail=(msg:keyof typeof notices)=>operationFailure(data,notices,msg,path+"?notice="+msg+(rev?"&item="+id:"")+"#inventory");
  for(const key of ["action","holder","confirmCount","quantity","total","minimum","due","previousDue","returnDue","movementNote",
    "responsible","title","location","category","variant","note"]){
    const fields=data.getAll(key);
    if(fields.length>1 || fields.some(x=>typeof x!=="string" || x.includes("\0")))return fail("invalid");
  }
  const number=(key:string)=>{
    if(!/^\d{1,7}$/.test(value(key))) return NaN;
    return Number(value(key));
  };
  const [old]=await prisma.$queryRaw<{body:Inventory;revision:number}[]>`
    SELECT body,revision FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id=${id} ORDER BY revision DESC LIMIT 1`;
  if((old?.revision??0)!==rev) return fail("stale");
  const action=value("action");
  let b:Inventory=old?.body??{title:"",location:"",category:"",note:"",minimum:0,archived:false,stock:{total:0,repair:0,loans:{}},detail:""};
  if(!old && action!=="edit") notFound();
  if(b.archived && action!=="restore") return fail("invalid");
  b.detail="";
  delete b.movementNote;
  async function allowed(key:string) {
    const where={tenantId:t,id:key.slice(7),isActive:true};
    if(key.startsWith("person:") && ctx.people) return Boolean(await prisma.person.findFirst({where,select:{id:true}}));
    if(key.startsWith("team:") && ctx.teams) return Boolean(await prisma.team.findFirst({where:{...where,id:key.slice(5)},select:{id:true}}));
    return false;
  }
  let label="";
  if(action==="edit") {
    b.title=value("title"); b.category=value("category"); b.variant=value("variant"); b.location=value("location");
    b.minimum=number("minimum"); b.note=value("note");
    if(!b.title||b.title.length>100||b.category.length>70||b.variant.length>60||b.note.length>1600||b.location.length>100) return fail("invalid");
    if(!old)b.stock.total=number("total");
    if(!Number.isSafeInteger(b.minimum)||!Number.isSafeInteger(b.stock.total))return fail("invalid");
    if(ctx.people && data.has("responsible")) {
      const key=value("responsible");
      if(key && (!key.startsWith("person:") || !await allowed(key))) return fail("invalid");
      b.responsible=key;
    }
    label=old?"Artikel bearbeitet":"Erfasst · "+b.stock.total;
  } else if(action==="count") {
    const counted=number("quantity"), note=value("movementNote");
    if(!Number.isSafeInteger(counted) || value("confirmCount")!=="yes") return fail("invalid");
    let before:number;
    try { before=available(b.stock); } catch { return fail("stock"); }
    if(counted!==before && !note) return fail("reason");
    try {
      b=stocktake(b,counted,ctx.today,note);
      label="Inventur · frei "+before+" → "+counted;
    } catch { return fail("stock"); }
  } else if(action==="archive" || action==="restore") {
    if(Object.keys(b.stock.loans).length || b.stock.repair || (action==="restore")!==b.archived) return fail("open");
    b.archived=action==="archive";
    label=b.archived?"Archiviert":"Wiederhergestellt";
  } else {
    if(!Object.hasOwn(moves,action)) return fail("invalid");
    const key=action as keyof typeof moves, qty=number("quantity"), holder=value("holder");
    if(!Number.isSafeInteger(qty))return fail("invalid");
    if((key==="issue" || key==="extend") && !await allowed(holder)) return fail("holder");
    if(onLoan(key) && (!Object.hasOwn(b.stock.loans,holder) ||
      !(holder.startsWith("team:")?ctx.teams:holder.startsWith("person:") && ctx.people))) return fail("holder");
    const note=value("movementNote");
    if(requiresReason(key) && !note) return fail("reason");
    const target=value("returnDue");
    try { b=book(b,key,qty,holder,value("due"),ctx.today,value("previousDue"),note,target); } catch { return fail("stock"); }
    label=moves[key]+" · "+qty+(key==="extend"?" · "+(value("previousDue")||"ohne Frist")+" → "+value("due"):
      key==="issue"?" · bis "+value("due"):target==="undated"?" · ohne Frist":target?" · Frist "+target:"");
  }
  const ok=await prisma.$executeRaw`
    INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
    VALUES(${t},${id},'stock',${rev+1},${JSON.stringify(b)}::jsonb,${user},${label}) ON CONFLICT DO NOTHING`;
  if(!ok) return fail("stale");
  revalidatePath(path);
  redirect(path+"?item="+id+"#inventory");
}
