"use server";

import { inventoryNotices as notices, operationFailure } from "./operation-feedback";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { lookupPeople } from "./lookup-people";
import { inventoryContext, operationTime } from "./access";
import {currentOperationAuthority, concurrentOperation} from "./mutation-authority";
import {available,physicalAvailable,reserved} from "./workflows";
import { normalizeBarcode, parseStockCode } from "./stock-identification";
import {assertTracking,normalizedSerial,trackingLabels,type TrackingMode} from "./inventory-tracking";
import { reviewerLabels } from "../reviewer-labels";
import type { MovementPage } from "./inventory";
import { book, stocktake, moves, onLoan, requiresReason, type Inventory } from "./inventory";

const path = "/vereinsleitung/material";
export async function findHolders(tenant:string, actor:string, term:string) {
  const ctx=await inventoryContext();
  if(tenant!==ctx.t || actor!==ctx.user || !ctx.people)return [];
  const rows=await lookupPeople(tenant,term);
  if(!rows.length)return [];
  const current=await inventoryContext();
  return current.t===tenant && current.user===actor && current.people&&
    await currentOperationAuthority(prisma,tenant,actor,{material:true,people:true})?rows:[];
}

export async function saveInventory(tenant:string,actor:string,id:string,rev:number,data:FormData) {
  const ctx=await inventoryContext();
  const {t,user}=ctx;
  if(t!==tenant || user!==actor || typeof id!=="string" || !/^[\w-]{1,110}$/.test(id) || !Number.isSafeInteger(rev) || rev<0) notFound();
  const value=(key:string)=>String(data.get(key)??"").trim();
  const fail=(msg:keyof typeof notices)=>operationFailure(data,notices,msg,path+"?notice="+msg+(rev?"&item="+id:"")+"#inventory");
  for(const key of ["action","holder","confirmCount","quantity","total","minimum","due","previousDue","returnDue","movementNote",
    "responsible","title","location","category","variant","note","barcode","trackingMode","serialNumber"]){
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
  delete b.batchId;
  async function allowed(key:string) {
    const where={tenantId:t,id:key.slice(7),isActive:true};
    if(key.startsWith("person:") && ctx.people) return Boolean(await prisma.person.findFirst({where,select:{id:true}}));
    if(key.startsWith("team:") && ctx.teams) return Boolean(await prisma.team.findFirst({where:{...where,id:key.slice(5)},select:{id:true}}));
    return false;
  }
  let label="";
  let needsPeople=false,needsTeams=false;
  let activeHolder="";

  if(action==="edit") {
    const mode=value("trackingMode")||"quantity",serial=value("serialNumber");
    if(old){
      if((data.has("trackingMode")&&mode!==(b.trackingMode??"quantity"))||(data.has("serialNumber")&&serial!==(b.serialNumber??"")))return fail("tracking");
    }else{
      if(!Object.hasOwn(trackingLabels,mode))return fail("tracking");
      if(mode!=="quantity")b.trackingMode=mode as TrackingMode;
      if(mode==="serialized"){const normalized=normalizedSerial(serial);if(!normalized)return fail("tracking");b.serialNumber=normalized;}
      else if(serial)return fail("tracking");
    }
    b.title=value("title"); b.category=value("category"); b.variant=value("variant"); b.location=value("location");
    b.minimum=number("minimum"); b.note=value("note");
    if(data.has("barcode")){
      const raw=value("barcode"),code=normalizeBarcode(raw);
      if(raw&&!code)return fail("barcode");
      if(code)b.barcode=code;else delete b.barcode;
    }
    if(!b.title||b.title.length>100||b.category.length>70||b.variant.length>60||b.note.length>1600||b.location.length>100) return fail("invalid");
    if(!old)b.stock.total=number("total");
    if(!Number.isSafeInteger(b.minimum)||!Number.isSafeInteger(b.stock.total))return fail("invalid");
    if(ctx.people && data.has("responsible")) {
      const key=value("responsible");
      if(key && (!key.startsWith("person:") || !await allowed(key))) return fail("invalid");
      b.responsible=key;needsPeople=true;activeHolder=key;
    }
    label=old?"Artikel bearbeitet":"Erfasst · "+b.stock.total;
  } else if(action==="count") {
    const counted=number("quantity"), note=value("movementNote");
    if(!Number.isSafeInteger(counted) || value("confirmCount")!=="yes") return fail("invalid");
    let before:number;
    try { before=physicalAvailable(b.stock); available(b.stock); } catch { return fail("stock"); }
    if(counted!==before && !note) return fail("reason");
    try {
      b=stocktake(b,counted,ctx.today,note);
      label="Inventur · Lager "+before+" → "+counted;
    } catch { return fail("stock"); }
  } else if(action==="archive" || action==="restore") {
    try { available(b.stock); if(reserved(b.stock))return fail("open"); }catch{return fail("stock");}
    if(Object.keys(b.stock.loans).length || b.stock.repair || (action==="restore")!==b.archived) return fail("open");
    b.archived=action==="archive";
    label=b.archived?"Archiviert":"Wiederhergestellt";
  } else {
    if(!Object.hasOwn(moves,action)) return fail("invalid");
    const key=action as keyof typeof moves, qty=number("quantity"), holder=value("holder");
    if(!Number.isSafeInteger(qty))return fail("invalid");
    // All new team issues require exact season and custodian through the batch flow.
    if(key==="issue"&&holder.startsWith("team:"))return fail("holder");
    if((key==="issue" || key==="extend") && !await allowed(holder)) return fail("holder");
    if(onLoan(key) && (!Object.hasOwn(b.stock.loans,holder) ||
      !(holder.startsWith("team:")?ctx.teams:holder.startsWith("person:") && ctx.people))) return fail("holder");
    if(onLoan(key)||key==="issue"||key==="extend"){
      needsPeople=holder.startsWith("person:");needsTeams=holder.startsWith("team:");
      if(key==="issue"||key==="extend")activeHolder=holder;
    }
    const note=value("movementNote");
    if(requiresReason(key) && !note) return fail("reason");
    const target=value("returnDue");
    try { b=book(b,key,qty,holder,value("due"),ctx.today,value("previousDue"),note,target); } catch { return fail("stock"); }
    label=moves[key]+" · "+qty+(key==="extend"?" · "+(value("previousDue")||"ohne Frist")+" → "+value("due"):
      key==="issue"?" · bis "+value("due"):target==="undated"?" · ohne Frist":target?" · Frist "+target:"");
  }
  try{assertTracking(b);}catch{return fail("tracking");}
  let ok:number;
  try{
    ok=await prisma.$transaction(async tx=>{
      if(!await currentOperationAuthority(tx,t,user,{material:true,people:needsPeople,teams:needsTeams}))notFound();
      if(activeHolder){
        const where={tenantId:t,isActive:true};
        const active=activeHolder.startsWith("person:")?
          await tx.person.findFirst({where:{...where,id:activeHolder.slice(7)},select:{id:true}}):
          await tx.team.findFirst({where:{...where,id:activeHolder.slice(5)},select:{id:true}});
        if(!active)return 0;
      }
      if(action==="edit"&&b.serialNumber){
        const duplicates=await tx.$queryRaw<{id:string}[]>`SELECT id FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest WHERE id<>${id} AND upper(body->>'serialNumber')=${b.serialNumber} LIMIT 1`;
        if(duplicates.length)return -2;
      }
      if(action==="edit"&&b.barcode){
        const duplicates=await tx.$queryRaw<{id:string}[]>`SELECT id FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest WHERE id<>${id} AND upper(body->>'barcode')=${b.barcode} LIMIT 1`;
        if(duplicates.length)return -1;
      }
      return tx.$executeRaw`
        INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
        VALUES(${t},${id},'stock',${rev+1},${JSON.stringify(b)}::jsonb,${user},${label}) ON CONFLICT DO NOTHING`;
    },{isolationLevel:"Serializable"});
  }catch(error){
    if(concurrentOperation(error))return fail("stale");
    throw error;
  }
  if(ok===-2)return fail("serial");
  if(ok===-1)return fail("barcode");
  if(!ok) return fail("stale");
  revalidatePath(path);
  redirect(path+"?item="+id+"#inventory");
}

// Read at most one page plus the opening balance, and reject a changed article.
// Historical names and the rest of the revision body are never client props.
export async function stockHistory(tenant:string, actor:string, id:string, revision:number, cursor:number):Promise<MovementPage|null> {
  const ctx=await inventoryContext();
  if(ctx.t!==tenant || ctx.user!==actor || typeof id!=="string" || !/^[\w-]{1,110}$/.test(id) ||
    !Number.isSafeInteger(revision) || !Number.isSafeInteger(cursor) || cursor<1 || cursor>revision)return null;
  type Snapshot={
    revision:number;action:string;changed:Date;actor:string;holder:string|null;note:string|null;
    total:number;repair:number;borrowed:number;reserved:number;fields:string[]
  };
  const rows=await prisma.$queryRaw<Snapshot[]>`
    SELECT s.revision,s.action,s.changed,s.actor,s.body->>'detail' AS holder,s.body->>'movementNote' AS note,
      (s.body#>>'{stock,total}')::float8 AS total,(s.body#>>'{stock,repair}')::float8 AS repair,
      COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(s.body#>'{stock,loans}')),0)::float8 AS borrowed,
      COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(s.body#>'{stock,reservations}')),0)::float8 AS reserved,
      ARRAY(SELECT label FROM (VALUES ('title','Artikel'),('category','Kategorie'),('variant','Variante'),
        ('location','Standort'),('barcode','Barcode'),('trackingMode','Bestandsart'),('serialNumber','Seriennummer'),('kitTargets','Kit-Ziele'),('orderRule','Trainerkatalog / Bestelllimit'),('minimum','Mindestbestand'),('responsible','Verantwortung'),('note','Notiz')) AS f(key,label)
        WHERE prior.id IS NOT NULL AND coalesce(s.body->>f.key,'')<>coalesce(prior.body->>f.key,'')) AS fields
    FROM "ClubOperation" s LEFT JOIN "ClubOperation" prior ON prior.tenant=s.tenant AND prior.kind=s.kind
      AND prior.id=s.id AND prior.revision=s.revision-1
    WHERE s.tenant=${tenant} AND s.id=${id} AND s.kind='stock' AND s.revision<=${cursor}
      AND (SELECT max(revision) FROM "ClubOperation" WHERE tenant=${tenant} AND id=${id} AND kind='stock')=${revision}
    ORDER BY s.revision DESC LIMIT 21`;
  if(rows[0]?.revision!==cursor)return null;
  const page=rows.slice(0,20);
  const recipients=(prefix:string)=>Array.from(new Set(page.flatMap(r=>r.holder?.startsWith(prefix)?[r.holder.slice(prefix.length)]:[])));
  const peopleKeys=recipients("person:"), teamKeys=recipients("team:");
  const [people,teams]=await Promise.all([
    ctx.people&&peopleKeys.length?prisma.person.findMany({where:{tenantId:tenant,id:{in:peopleKeys}},select:{id:true,firstName:true,lastName:true}}):[],
    ctx.teams&&teamKeys.length?prisma.team.findMany({where:{tenantId:tenant,id:{in:teamKeys}},select:{id:true,name:true}}):[]
  ]);
  const end=await inventoryContext();
  if(end.t!==tenant||end.user!==actor||ctx.people!==end.people||ctx.teams!==end.teams||
    !await currentOperationAuthority(prisma,tenant,actor,{material:true,people:ctx.people,teams:ctx.teams}))return null;
  const names=new Map<string,string>();
  for(const p of reviewerLabels(people.map(p=>({id:p.id,name:p.firstName+" "+p.lastName})),"Person"))names.set("person:"+p.id,p.name);
  for(const t of reviewerLabels(teams,"Team"))names.set("team:"+t.id,t.name);
  const clock=operationTime(end.zone);
  const free=(row:Snapshot)=>row.total-row.repair-row.borrowed-row.reserved;
  return {entries:page.map((row,i)=>{
    const previous=rows[i+1];
    return {
      revision:row.revision,action:row.action,by:row.actor===actor?"Ich":"Vereinsverwaltung",
      instant:row.changed.toISOString(),when:clock.format(row.changed),
      holder:row.holder?names.get(row.holder)??"Nicht verfügbar":"",note:row.note??"",
      free:free(row),total:row.total,borrowed:row.borrowed,reserved:row.reserved,repair:row.repair,changes:row.fields,
      previousFree:previous?.revision===row.revision-1?free(previous):null
    };
  }),next:rows[20]?.revision??null};
}

export async function resolveStockScan(tenant:string,actor:string,raw:string):Promise<{id:string;label:string}|null>{
  const ctx=await inventoryContext(),code=parseStockCode(raw);
  if(ctx.t!==tenant||ctx.user!==actor||!code||!await currentOperationAuthority(prisma,tenant,actor,{material:true}))return null;
  const rows=await prisma.$queryRaw<{id:string;body:Inventory}[]>`
    SELECT id,body FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
      WHERE tenant=${tenant} AND kind='stock' AND (${code.kind}<>'id' OR id=${code.value}) ORDER BY id,revision DESC) latest
    WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb)
      AND (${code.kind}='id' OR upper(body->>'barcode')=${code.value}) LIMIT 2`;
  const end=await inventoryContext();
  if(rows.length!==1||end.t!==tenant||end.user!==actor||!await currentOperationAuthority(prisma,tenant,actor,{material:true}))return null;
  const row=rows[0];
  return {id:row.id,label:[row.body.title,row.body.variant,row.body.serialNumber].filter(Boolean).join(" ")};
}
