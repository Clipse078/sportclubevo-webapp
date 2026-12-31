import "server-only";
import { notFound } from "next/navigation";
import {Prisma} from "@prisma/client";
import {prisma} from "@/lib/db/prisma";
import {currentTrainerAllocationWhere} from "@/lib/teams/current-trainer-scope";
import {inventoryContext} from "./access";
import {currentOperationAuthority} from "./mutation-authority";
import {validOrderCart,type TeamOrderCart} from "./team-order-cart";
import {lineStock} from "./team-order-fulfilment";
import type {Inventory} from "./inventory";
export async function readTeamOrderReview(ctx:Awaited<ReturnType<typeof inventoryContext>>){
  if(!ctx.teams||!await currentOperationAuthority(prisma,ctx.t,ctx.user,{material:true,teams:true}))notFound();
  const result=await prisma.$transaction(async tx=>{
    if(!await currentOperationAuthority(tx,ctx.t,ctx.user,{material:true,teams:true}))notFound();
    const people=ctx.people&&await currentOperationAuthority(tx,ctx.t,ctx.user,{material:true,teams:true,people:true});
    const carts=await tx.$queryRaw<{id:string;revision:number;body:TeamOrderCart;changed:Date}[]>`SELECT id,revision,body,changed FROM (SELECT DISTINCT ON(id) id,revision,body,changed FROM "ClubOperation" WHERE tenant=${ctx.t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND body->>'cartState' IN ('submitted','reviewed') ORDER BY changed DESC,id LIMIT 501`;
    if(carts.length>500||carts.some(c=>!validOrderCart(c.body)))return null;
    const stockIds=[...new Set(carts.flatMap(c=>c.body.lines.map(l=>l.id)))];
    const [scopes,stock,tenant]=await Promise.all([
      tx.teamSeason.findMany({where:{id:{in:carts.map(c=>c.body.teamSeasonId)},team:{tenantId:ctx.t}},select:{id:true,teamId:true,status:true,team:{select:{name:true,isActive:true}},season:{select:{name:true,isActive:true}}}}),
      stockIds.length?tx.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${ctx.t} AND kind='stock' AND id IN (${Prisma.join(stockIds)}) ORDER BY id,revision DESC`:[],
      people?tx.tenant.findUnique({where:{id:ctx.t},select:{key:true}}):null
    ]);
    const trainers=people&&tenant&&carts.length?await tx.trainerTeamMember.findMany({
      where:{OR:carts.map(c=>currentTrainerAllocationWhere({tenantId:ctx.t,tenantKey:tenant.key,userId:c.body.orderOwner,teamId:c.body.teamId,teamSeasonId:c.body.teamSeasonId}))},
      select:{teamSeasonId:true,person:{select:{id:true,userId:true,firstName:true,lastName:true}}}
    }):[];
    const byId=new Map(scopes.map(s=>[s.id,s])),stockById=new Map(stock.map(s=>[s.id,s]));
    return carts.map(c=>{
      const scope=byId.get(c.body.teamSeasonId),valid=scope?.teamId===c.body.teamId;
      const current=Boolean(valid&&scope.team.isActive&&scope.season.isActive&&scope.status==="ACTIVE");
      const candidates=trainers.filter(t=>t.teamSeasonId===c.body.teamSeasonId&&t.person.userId===c.body.orderOwner);
      const custodian=current&&candidates.length===1?candidates[0].person:null;
      return {id:c.id,revision:c.revision,changed:c.changed.toISOString(),team:valid?scope.team.name:"Team prüfen",season:valid?scope.season.name:"Saison prüfen",current,custodian:custodian?{id:custodian.id,name:[custodian.firstName,custodian.lastName].join(" ")}:null,lines:c.body.lines.map(l=>({id:l.id,title:l.title,quantity:l.quantity,issued:l.issued??0,reviewedShortage:l.reviewedShortage??0,reviewedStockRevision:l.reviewedStockRevision??0,receiptQuantity:(l.receiptLinks??[]).reduce((n,r)=>n+r.quantity,0),receiptPlanQuantity:(l.receiptLinks??[]).filter(r=>r.reviewStockRevision===l.reviewedStockRevision).reduce((n,r)=>n+r.quantity,0),...lineStock(c.body,l,stockById.get(l.id))}))};
    });
  },{isolationLevel:"RepeatableRead"});
  const fresh=await inventoryContext();
  if(fresh.t!==ctx.t||fresh.user!==ctx.user||!fresh.teams||fresh.people!==ctx.people||!await currentOperationAuthority(prisma,ctx.t,ctx.user,{material:true,teams:true,...(ctx.people?{people:true}:{})}))notFound();
  return result;
}
