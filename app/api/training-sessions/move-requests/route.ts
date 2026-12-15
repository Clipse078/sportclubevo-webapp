import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { coordinator, decideMove, moveFailure } from "@/lib/training/training-move-requests";

async function handle(req:NextRequest){
  const body=req.method==="POST"?await req.json().catch(()=>null):null;
  const manage=PERMISSIONS.TRAININGS_MANAGE,review=PERMISSIONS.PLANNING_ALLOCATIONS_MANAGE;
  const auth=await requireApiAnyPermission(req.method==="GET"?[manage,review,PERMISSIONS.EVENTS_MANAGE]:body?.decision==="WITHDRAWN"?[manage,PERMISSIONS.EVENTS_MANAGE]:[review]);
  if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
  const tenantId=auth.session.user.activeTenantId;
  const actor=auth.session.user.effectiveUserId??auth.session.user.id;
  if(!tenantId||!actor||auth.session.user.id!==actor)return NextResponse.json({error:"Kein Zugriff."},{status:403});
  if(req.method==="POST"){
    if(typeof body?.id!=="string")return NextResponse.json({error:"Anfrage fehlt."},{status:400});
    try{await decideMove(tenantId,actor,body.id,body.decision);return NextResponse.json({ok:true});}
    catch(err){return moveFailure(err)}
  }
  const canReview=await coordinator(tenantId,actor);
  const cursor=req.nextUrl.searchParams.get("after");
  const rows=await prisma.trainingMoveRequest.findMany({where:{tenantId,...(canReview?{}:{requesterId:actor}),status:req.nextUrl.searchParams.has("history")?{not:"PENDING"}:"PENDING"},
    orderBy:[{requestedAt:"desc"},{id:"desc"}],take:101,...(cursor?{cursor:{id:cursor},skip:1}:{})});
  const people=rows.length?await prisma.person.findMany({where:{tenantId,userId:{in:[...new Set(rows.map(row=>row.requesterId))]}},
    select:{userId:true,firstName:true,lastName:true,imageUrl:true}}):[];
  const names=new Map(people.map(person=>[person.userId,{name:[person.firstName,person.lastName].join(" ").trim(),imageUrl:person.imageUrl}]));
  return NextResponse.json(rows.slice(0,100).map(({id,summary,status,originalStart,originalEnd,targetStart,targetEnd,timezone,requesterId})=>
    ({id,summary,status,originalStart,originalEnd,targetStart,targetEnd,timezone,requester:names.get(requesterId),mine:requesterId===actor})),
    {headers:{"Cache-Control":"private, no-store","X-More":rows.length>100?"1":"0"}});
}
export {handle as GET,handle as POST};
