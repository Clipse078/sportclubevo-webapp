import "server-only";
import { notFound } from "next/navigation";
import {prisma} from "@/lib/db/prisma";
import {inventoryContext} from "./access";
import {currentOperationAuthority} from "./mutation-authority";
import {validOrderCart,type TeamOrderCart} from "./team-order-cart";
export async function readTeamOrderReview(ctx:Awaited<ReturnType<typeof inventoryContext>>){
  if(!ctx.teams||!await currentOperationAuthority(prisma,ctx.t,ctx.user,{material:true,teams:true}))notFound();
  const result=await prisma.$transaction(async tx=>{
    if(!await currentOperationAuthority(tx,ctx.t,ctx.user,{material:true,teams:true}))notFound();
    const carts=await tx.$queryRaw<{id:string;body:TeamOrderCart;changed:Date}[]>`SELECT id,body,changed FROM (SELECT DISTINCT ON(id) id,body,changed FROM "ClubOperation" WHERE tenant=${ctx.t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND body->>'cartState'='submitted' ORDER BY changed DESC,id LIMIT 501`;
    if(carts.length>500||carts.some(c=>!validOrderCart(c.body)))return null;
    const scopes=await tx.teamSeason.findMany({where:{id:{in:carts.map(c=>c.body.teamSeasonId)},team:{tenantId:ctx.t}},select:{id:true,teamId:true,status:true,team:{select:{name:true,isActive:true}},season:{select:{name:true,isActive:true}}}});
    const byId=new Map(scopes.map(s=>[s.id,s]));
    return carts.map(c=>{
      const scope=byId.get(c.body.teamSeasonId),valid=scope?.teamId===c.body.teamId;
      return {id:c.id,changed:c.changed.toISOString(),team:valid?scope.team.name:"Team prüfen",season:valid?scope.season.name:"Saison prüfen",current:Boolean(valid&&scope.team.isActive&&scope.season.isActive&&scope.status==="ACTIVE"),lines:c.body.lines.map(l=>({title:l.title,quantity:l.quantity,missing:l.missing}))};
    });
  },{isolationLevel:"RepeatableRead"});
  const fresh=await inventoryContext();
  if(fresh.t!==ctx.t||fresh.user!==ctx.user||!fresh.teams||!await currentOperationAuthority(prisma,ctx.t,ctx.user,{material:true,teams:true}))notFound();
  return result;
}
