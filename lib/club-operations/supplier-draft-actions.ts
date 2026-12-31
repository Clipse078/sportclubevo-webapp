"use server";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import {currentTrainerAllocationWhere} from "@/lib/teams/current-trainer-scope";
import {validOrderCart,type TeamOrderCart} from "./team-order-cart";
import { buildSupplierDraft,demandLines,reservationRequestIds,reviewedDemandLines,type Choice,type SupplierParty,type DemandLine,type DemandReservation } from "./supplier-draft";
import type {Inventory} from "./inventory";
import { Prisma } from "@prisma/client";
import {canReadFinanceCommitmentPolicy} from "@/lib/finance/commitment/finance-commitment-authorization";
import {loadFinanceCommitmentApprovalPolicyReadModel} from "@/lib/finance/services/finance-commitment-approval-policy-service";
import {parseSupplierQuote,assessSupplierQuote,type SupplierQuoteResult} from "./supplier-quote-policy";
import type {FinanceAuthContext} from "@/lib/finance/finance-authorization";
async function authority(db:Prisma.TransactionClient,t:string,user:string){
  if(!await currentOperationAuthority(db,t,user,{material:true,teams:true}))return false;
  const tenant=await db.tenant.findFirst({where:{id:t,status:"ACTIVE"},select:{key:true}});
  if(!tenant)return false;
  const rights=await readFreshRecordSources(db,{tenantId:t,tenantKey:tenant.key,userId:user});
  return Boolean(rights&&[P.FINANCE_VIEW,P.FINANCE_ADMIN].every(key=>!rights.denied.has(key)&&(rights.tenant.includes(key)||rights.platform.includes(key))));
}
export async function canPreviewSupplierDraft(t:string,user:string){
  const ctx=await inventoryContext();
  return ctx.t===t&&ctx.user===user&&ctx.teams&&await authority(prisma,t,user);
}
type Snapshot={lines:DemandLine[];suppliers:SupplierParty[]};
async function snapshot(db:Prisma.TransactionClient,t:string,user:string):Promise<Snapshot|null>{
  if(!await authority(db,t,user))return null;
  const [rows,suppliers,seasons]=await Promise.all([
    db.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb) AND COALESCE(body->>'trackingMode','quantity')='quantity' AND body ? 'kitTargets' LIMIT 1001`,
    db.clubFinanceParty.findMany({where:{tenantId:t,supplier:true,archived:false},select:{id:true,name:true,version:true},orderBy:[{name:"asc"},{id:"asc"}],take:501}),
    db.teamSeason.findMany({where:{status:"ACTIVE",team:{tenantId:t,isActive:true}},select:{id:true,teamId:true,team:{select:{name:true}},season:{select:{name:true}}},take:501})
  ]);
  if(rows.length>1000||suppliers.length>500||seasons.length>500)return null;
  try{
    const ids=reservationRequestIds(rows);
    const holds=ids.length?await db.$queryRaw<DemandReservation[]>`
      SELECT id,COALESCE(body->>'state'='submitted' AND NOT (body @> '{"archived":true}'::jsonb)
        AND NULLIF(body->>'owner','') IS NOT NULL AND NULLIF(body->>'reviewer','') IS NOT NULL
        AND body->>'owner'<>body->>'reviewer'
        AND (NULLIF(body->>'assignedReviewer','') IS NULL OR body->>'assignedReviewer'=body->>'reviewer'),false) AS "workflowValid",
        jsonb_strip_nulls(jsonb_build_object('article',body#>'{material,article}','title',body#>'{material,title}',
          'team',body#>'{material,team}','teamName',body#>'{material,teamName}','teamSeasonId',body#>'{material,teamSeasonId}',
          'quantity',body#>'{material,quantity}','due',body#>'{material,due}',
          'reservationId',body#>'{material,reservationId}','shortage',body#>'{material,shortage}')) AS material
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='request' AND id IN (${Prisma.join(ids)}) ORDER BY id,revision DESC) latest`: [];
    return {suppliers,lines:demandLines(rows,seasons.map(s=>({id:s.id,teamId:s.teamId,team:s.team.name,season:s.season.name})),holds)};
  }catch{return null;}
}
export async function loadSupplierDraft(t:string,user:string){
  if(!await canPreviewSupplierDraft(t,user))return null;
  const result=await prisma.$transaction(tx=>snapshot(tx,t,user),{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:null;
}
export async function previewSupplierDraft(t:string,user:string,choices:Choice[]){
  if(!Array.isArray(choices)||choices.length>100||!await canPreviewSupplierDraft(t,user))return {ok:false as const,message:"Berechtigung oder Auswahl prüfen."};
  const result=await prisma.$transaction(async tx=>{
    const source=await snapshot(tx,t,user);
    if(!source)return {ok:false as const,message:"Bedarf nicht verfügbar."};
    try{return {ok:true as const,groups:buildSupplierDraft(source.lines,source.suppliers,choices)}}catch{return {ok:false as const,message:"Bedarf, Lagerbestand oder Lieferant geändert. Bitte neu laden und prüfen."};}
  },{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:{ok:false as const,message:"Berechtigung geändert."};
}

async function reviewedSnapshot(db:Prisma.TransactionClient,t:string,user:string):Promise<Snapshot|null>{
  if(!await authority(db,t,user))return null;
  const [carts,suppliers,tenant]=await Promise.all([
    db.$queryRaw<{id:string;revision:number;body:TeamOrderCart}[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND body->>'cartState'='reviewed' LIMIT 501`,
    db.clubFinanceParty.findMany({where:{tenantId:t,supplier:true,archived:false},select:{id:true,name:true,version:true},orderBy:[{name:"asc"},{id:"asc"}],take:501}),
    db.tenant.findUnique({where:{id:t},select:{key:true}})
  ]);
  if(!tenant||carts.length>500||suppliers.length>500||carts.some(c=>!validOrderCart(c.body)))return null;
  const selected=carts.filter(c=>c.body.lines.some(l=>l.reviewedShortage));
  if(!selected.length)return {lines:[],suppliers};
  const [trainers,seasons]=await Promise.all([
    db.trainerTeamMember.findMany({where:{OR:selected.map(c=>currentTrainerAllocationWhere({tenantId:t,tenantKey:tenant.key,userId:c.body.orderOwner,teamId:c.body.teamId,teamSeasonId:c.body.teamSeasonId}))},select:{teamSeasonId:true,person:{select:{userId:true}}}}),
    db.teamSeason.findMany({where:{id:{in:selected.map(c=>c.body.teamSeasonId)},status:"ACTIVE",team:{tenantId:t,isActive:true}},select:{id:true,teamId:true,team:{select:{name:true}},season:{select:{name:true}}}})
  ]);
  const current=selected.filter(c=>trainers.filter(a=>a.teamSeasonId===c.body.teamSeasonId&&a.person.userId===c.body.orderOwner).length===1);
  const ids=[...new Set(current.flatMap(c=>c.body.lines.filter(l=>l.reviewedShortage).map(l=>l.id)))];
  const rows=ids.length?await db.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id IN (${Prisma.join(ids)}) ORDER BY id,revision DESC`:[];
  try{return {suppliers,lines:reviewedDemandLines(rows,seasons.map(s=>({id:s.id,teamId:s.teamId,team:s.team.name,season:s.season.name})),current)}}catch{return null;}
}
export async function loadReviewedSupplierDraft(t:string,user:string){
  if(!await canPreviewSupplierDraft(t,user))return null;
  const result=await prisma.$transaction(tx=>reviewedSnapshot(tx,t,user),{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:null;
}
export async function previewReviewedSupplierDraft(t:string,user:string,choices:Choice[]){
  if(!Array.isArray(choices)||choices.length>100||!await canPreviewSupplierDraft(t,user))return {ok:false as const,message:"Berechtigung oder Auswahl prüfen."};
  const result=await prisma.$transaction(async tx=>{
    const source=await reviewedSnapshot(tx,t,user);
    if(!source)return {ok:false as const,message:"Bedarf nicht verfügbar."};
    try{return {ok:true as const,groups:buildSupplierDraft(source.lines,source.suppliers,choices)}}catch{return {ok:false as const,message:"Bedarf, Lagerbestand oder Lieferant geändert. Bitte neu laden und prüfen."};}
  },{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:{ok:false as const,message:"Berechtigung geändert."};
}

async function quoteAuthority(db:Prisma.TransactionClient,t:string,user:string):Promise<FinanceAuthContext|null>{
  if(!await authority(db,t,user))return null;
  const tenant=await db.tenant.findFirst({where:{id:t,status:"ACTIVE"},select:{key:true}});
  const rights=tenant?await readFreshRecordSources(db,{tenantId:t,tenantKey:tenant.key,userId:user}):null;
  if(!rights)return null;
  const ctx={tenantId:t,userId:user,permissionKeys:new Set([...rights.tenant,...rights.platform]),deniedPermissionKeys:rights.denied};
  return canReadFinanceCommitmentPolicy(ctx)?ctx:null;
}
/** Read-only, server-authoritative evaluation of the exact current supplier draft.
 * No quote, approval, reservation, obligation or budget record is written. */
export async function previewSupplierQuotePolicy(t:string,user:string,reviewed:boolean,choices:Choice[],supplierId:string,gross:string,currency:string):Promise<SupplierQuoteResult>{
  const unavailable={ok:false as const,message:"Berechtigung, Angebot oder Bedarf prüfen. Es wurde nichts gespeichert."};
  if(typeof reviewed!=="boolean"||typeof supplierId!=="string"||!/^[\w-]{1,110}$/.test(supplierId)||!Array.isArray(choices)||choices.length>100||!await canPreviewSupplierDraft(t,user))return unavailable;
  let quote;
  try{quote=parseSupplierQuote(gross,currency)}catch{return {ok:false,message:"Gültigen Brutto-Angebotsbetrag und ISO-Währung eingeben."};}
  const result=await prisma.$transaction(async tx=>{
    const ctx=await quoteAuthority(tx,t,user);
    if(!ctx)return unavailable;
    const source=await (reviewed?reviewedSnapshot:snapshot)(tx,t,user);
    if(!source)return unavailable;
    try{
      const groups=buildSupplierDraft(source.lines,source.suppliers,choices);
      if(!groups.some(g=>g.supplier.id===supplierId))return unavailable;
      const policy=await loadFinanceCommitmentApprovalPolicyReadModel(tx,ctx);
      return {ok:true as const,assessment:assessSupplierQuote(quote,policy)};
    }catch{return {ok:false as const,message:"Aktuelle Finanzwährung, Richtlinie, Bedarf oder Lieferant prüfen."};}
  },{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)&&await quoteAuthority(prisma,t,user)?result:unavailable;
}
