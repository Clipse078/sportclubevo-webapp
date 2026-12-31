import "server-only";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import {currentOperationAuthority} from "./mutation-authority";
import { activeCustodySeasons } from "./season-custody";
import { lookupPeople } from "./lookup-people";
import { articleLabel, type MaterialRequest } from "./requests";
import type { TrackingMode } from "./inventory-tracking";

// Internal helper for already authorised requests. Only an approved request
// needs the aggregate quantity currently held by this particular team.
export async function materialOptions(t:string,focus?:MaterialRequest,issued=false,requestId?:string){
  const [articles,teams]=await Promise.all([
    prisma.$queryRaw<{id:string;title:string;variant?:string;serialNumber?:string;trackingMode:TrackingMode;location:string;free:number;held:number|null;reservedForRequest:number|null}[]>`
      SELECT id,body->>'title' AS title,body->>'variant' AS variant,body->>'serialNumber' AS "serialNumber",COALESCE(body->>'trackingMode','quantity') AS "trackingMode",body->>'location' AS location,
        CASE WHEN ${issued} THEN COALESCE((body#>'{stock,loans}'->>(${"team:"+(focus?.team??"")}::text))::float8,0) END AS held,
        CASE WHEN ${Boolean(focus?.reservationId&&focus.reservationId===requestId)} THEN COALESCE((body#>'{stock,reservations}'->>(${requestId??""}::text))::float8,0) END AS "reservedForRequest",
        ((body#>>'{stock,total}')::numeric-(body#>>'{stock,repair}')::numeric-
        COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(body#>'{stock,loans}')),0)-
        COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(body#>'{stock,reservations}')),0))::float8 AS free
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='stock' AND (${!focus} OR id=${focus?.article??""})
        ORDER BY id,revision DESC) latest
      WHERE COALESCE((body->>'archived')::boolean,false)=false AND NOT (body @> '{"sample":true}'::jsonb) AND COALESCE(body->>'trackingMode','quantity') IN ('quantity','serialized') ORDER BY title,variant,location,id`,
    prisma.team.findMany({where:{tenantId:t,isActive:true,...(focus?{id:focus.team}:{})},select:{id:true,name:true},orderBy:{name:"asc"}}),
  ]);
  const offers=articles.filter(a=>Number.isSafeInteger(a.free)&&a.free>=0)
    .map(a=>({id:a.id,name:articleLabel(a),free:a.free,trackingMode:a.trackingMode,...(focus?.reservationId&&focus.reservationId===requestId&&a.reservedForRequest!==null?{reservedForRequest:a.reservedForRequest}:{})}));
  return {articles,teams,offers};
}

// Empty forms do not fetch a stock catalogue. Load it on explicit expansion,
// bound to the original operator, and project only safe selector values.
export async function requestOptions(tenant:string,actor:string){
  "use server";
  async function allowed(){
    const ctx=await inventoryContext("forms");
    return ctx.t===tenant && ctx.user===actor && ctx.teams && ctx.people;
  }
  if(!await allowed())return null;
  const {offers,teams}=await materialOptions(tenant);
  if(!await allowed()||!await currentOperationAuthority(prisma,tenant,actor,{material:true,teams:true,people:true}))return null;
  return {articles:offers,teams:teams.map(({id,name})=>({id,name}))};
}


async function allowedCustody(tenant:string,actor:string){
  const ctx=await inventoryContext("forms");
  return ctx.t===tenant&&ctx.user===actor&&ctx.teams&&ctx.people&&
    await currentOperationAuthority(prisma,tenant,actor,{material:true,teams:true,people:true});
}
export async function requestSeasons(tenant:string,actor:string,team:string){
  "use server";
  if(typeof team!=="string"||!/^[\w-]{1,110}$/.test(team)||!await allowedCustody(tenant,actor))return [];
  const seasons=await activeCustodySeasons(prisma,tenant,team);
  return await allowedCustody(tenant,actor)?seasons:[];
}
export async function requestCustodians(tenant:string,actor:string,term:string){
  "use server";
  if(!await allowedCustody(tenant,actor))return [];
  const results=await lookupPeople(tenant,term,true);
  return await allowedCustody(tenant,actor)?results:[];
}
