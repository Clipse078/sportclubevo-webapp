"use server";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority } from "./mutation-authority";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { buildSupplierDraft,demandLines,reservationRequestIds,type Choice,type SupplierParty,type DemandLine,type DemandReservation } from "./supplier-draft";
import type {Inventory} from "./inventory";
import { Prisma } from "@prisma/client";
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
