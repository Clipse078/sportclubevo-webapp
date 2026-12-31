"use server";
import { prisma } from "@/lib/db/prisma";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import {ownAccountMembershipScope,ownAccountActiveMembershipWhere,type OwnAccountMembershipScope} from "@/lib/auth/active-tenant-membership";
import {readFreshRecordSources} from "@/lib/permissions/services/effective-permission-resolver";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";
import {currentTrainerAllocationWhere} from "@/lib/teams/current-trainer-scope";
import {cartCatalogue,cartLines,cartId,validOrderCart,type CartChoice,type TeamOrderCart} from "./team-order-cart";
import {concurrentOperation} from "./mutation-authority";
import type {Inventory} from "./inventory";
import type {Prisma} from "@prisma/client";
import {projectTrainerTeamEquipment,TRAINER_EQUIPMENT_ARTICLE_LIMIT,type TrainerEquipmentSource} from "./trainer-team-equipment";
const id=/^[-\w]{1,110}$/;
async function sessionScope(t:string,user:string){
  const session=await getRequestAuthSession();
  const scope=session?.user?ownAccountMembershipScope(session.user):null;
  return scope&&scope.tenantId===t&&scope.userId===user?scope:null;
}
async function authority(db:Prisma.TransactionClient,scope:OwnAccountMembershipScope,team:string,season:string){
  if(![team,season].every(x=>typeof x==="string"&&id.test(x)))return false;
  const member=await db.tenantMembership.findFirst({where:ownAccountActiveMembershipWhere(scope),select:{tenant:{select:{key:true}}}});
  if(!member)return false;
  const rights=await readFreshRecordSources(db,{tenantId:scope.tenantId,tenantKey:member.tenant.key,userId:scope.userId});
  if(!rights||![P.TEAMS_VIEW,P.TEAMS_MANAGE].some(key=>!rights.denied.has(key)&&(rights.tenant.includes(key)||rights.platform.includes(key))))return false;
  return Boolean(await db.trainerTeamMember.findFirst({where:currentTrainerAllocationWhere({tenantId:scope.tenantId,tenantKey:member.tenant.key,userId:scope.userId,teamId:team,teamSeasonId:season}),select:{id:true}}));
}
export async function canUseTeamOrderCart(t:string,user:string,team:string,season:string){
  const scope=await sessionScope(t,user);return Boolean(scope&&await authority(prisma,scope,team,season));
}
type Row={id:string;revision:number;body:TeamOrderCart};
async function catalogue(db:Prisma.TransactionClient,t:string,team:string,season:string){
  const rows=await db.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb) AND (body->'kitTargets' @> jsonb_build_array(jsonb_build_object('teamSeasonId',${season}::text)) OR body#>>'{orderRule,visible}'='true') LIMIT 1001`;
  if(rows.length>1000)return null;
  try{return cartCatalogue(rows,team,season)}catch{return null;}
}
async function ownSeasonEquipment(db:Prisma.TransactionClient,t:string,team:string,season:string){
  const rows=await db.$queryRaw<TrainerEquipmentSource[]>`SELECT id,jsonb_build_object('title',body->'title','variant',body->'variant','category',body->'category','archived',body->'archived','sample',body->'sample','stock',body->'stock','lots',body->'lots') AS body
    FROM (SELECT DISTINCT ON(id) id,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest
    WHERE NOT (body @> '{"sample":true}'::jsonb) AND body->'lots' @> jsonb_build_array(jsonb_build_object('holder',${"team:"+team}::text,'custody',jsonb_build_object('teamSeasonId',${season}::text)))
    ORDER BY id LIMIT ${TRAINER_EQUIPMENT_ARTICLE_LIMIT+1}`;
  // jsonb_build_object emits null for an absent optional variant; normalize it.
  return projectTrainerTeamEquipment(rows.map(row=>({...row,body:{...row.body,variant:row.body.variant??undefined}})),team,season);
}
async function openCarts(db:Prisma.TransactionClient,t:string,team:string,season:string){
  // The distinct marker and orderOwner (not owner/reviewer) intentionally
  // isolate these non-financial queue records from generic approval forms.
  return db.$queryRaw<Row[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND body->>'teamId'=${team} AND body->>'teamSeasonId'=${season} AND body->>'cartState' IN ('submitted','reviewed') LIMIT 2`;
}
export async function loadTeamOrderCart(t:string,user:string,team:string,season:string){
  const scope=await sessionScope(t,user);if(!scope)return null;
  const result=await prisma.$transaction(async tx=>{
    if(!await authority(tx,scope,team,season))return null;
    const [articles,carts,equipment]=await Promise.all([catalogue(tx,t,team,season),openCarts(tx,t,team,season),ownSeasonEquipment(tx,t,team,season)]);
    if(!articles||carts.length>1||carts.some(c=>!validOrderCart(c.body)))return null;
    const own=carts.find(c=>c.body.orderOwner===user);
    return {articles,equipment,open:carts.length>0,own:own?{id:own.id,revision:own.revision,lines:own.body.lines,cartState:own.body.cartState}:null};
  },{isolationLevel:"RepeatableRead"});
  return await authority(prisma,scope,team,season)?result:null;
}
const failed={ok:false as const,message:"Berechtigung, Warenkorb oder Bestand geändert. Bitte neu laden."};
export async function submitTeamOrderCart(t:string,user:string,team:string,season:string,token:string,choices:CartChoice[]){
  const scope=await sessionScope(t,user);if(!scope||typeof token!=="string"||!cartId.test(token)||!Array.isArray(choices)||choices.length>50)return failed;
  try{
    return await prisma.$transaction(async tx=>{
      if(!await authority(tx,scope,team,season))return failed;
      const carts=await openCarts(tx,t,team,season);
      if(carts.length){
        const existing=carts.length===1&&carts[0].id===token&&validOrderCart(carts[0].body)&&carts[0].body.orderOwner===user?carts[0]:null;
        const same=existing&&choices.length===existing.body.lines.length&&existing.body.lines.every(l=>choices.some(c=>c&&c.id===l.id&&c.revision===l.revision&&c.quantity===l.quantity));
        return existing&&same&&existing.body.cartState==="submitted"?{ok:true as const,id:existing.id,revision:existing.revision,lines:existing.body.lines}:{ok:false as const,message:"Für diese Team-Saison liegt bereits ein offener Bedarf vor."};
      }
      const articles=await catalogue(tx,t,team,season);if(!articles)return failed;
      let lines;try{lines=cartLines(articles,choices)}catch{return failed;}
      const body:TeamOrderCart={type:"team-material-cart-v1",orderOwner:user,teamId:team,teamSeasonId:season,cartState:"submitted",lines};
      const written=await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${token},'request',1,${JSON.stringify(body)}::jsonb,${user},'Team-Materialbedarf eingereicht') ON CONFLICT DO NOTHING`;
      return written===1?{ok:true as const,id:token,revision:1,lines}:failed;
    },{isolationLevel:"Serializable"});
  }catch(error){if(concurrentOperation(error))return failed;throw error;}
}
export async function withdrawTeamOrderCart(t:string,user:string,team:string,season:string,token:string,revision:number){
  const scope=await sessionScope(t,user);if(!scope||typeof token!=="string"||!cartId.test(token)||!Number.isSafeInteger(revision)||revision<1)return false;
  try{return await prisma.$transaction(async tx=>{
    if(!await authority(tx,scope,team,season))return false;
    const [row]=await tx.$queryRaw<Row[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND id=${token} AND kind='request' ORDER BY revision DESC LIMIT 1`;
    if(!row||row.revision!==revision||!validOrderCart(row.body)||row.body.orderOwner!==user||row.body.teamId!==team||row.body.teamSeasonId!==season||row.body.cartState!=="submitted")return false;
    const body={...row.body,cartState:"withdrawn"};
    return await tx.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${t},${token},'request',${revision+1},${JSON.stringify(body)}::jsonb,${user},'Team-Materialbedarf zurückgezogen') ON CONFLICT DO NOTHING`===1;
  },{isolationLevel:"Serializable"})}catch(error){if(concurrentOperation(error))return false;throw error;}
}
