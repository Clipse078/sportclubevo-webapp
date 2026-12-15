import { NextRequest, NextResponse } from "next/server";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { eventMoveSource } from "@/lib/training/event-move-source";
import { trainingSuggestions } from "@/lib/training/training-availability";
import { requestEventMove, moveFailure } from "@/lib/training/training-move-requests";
import { isoToLocalDate, isoToLocalTime } from "@/lib/planning-hub/planner-time";
import { prisma } from "@/lib/db/prisma";

async function handle(req:NextRequest,{params}:{params:Promise<{eventId:string}>}){
  const access=await requireApiAnyPermission([PERMISSIONS.EVENTS_MANAGE]);
  if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
  const user=access.session.user;
  const tenantId=user.activeTenantId;
  if(!tenantId||!user.id||(user.effectiveUserId&&user.effectiveUserId!==user.id))
    return NextResponse.json({error:"Kein Zugriff."},{status:403});
  const {eventId}=await params;
  const kind=req.nextUrl.searchParams.get("kind");
  if(kind!=="club"&&kind!=="tournament")return NextResponse.json({error:"Aktivität fehlt."},{status:400});
  const headers={"Cache-Control":"private, no-store"};
  try{
    const s=await eventMoveSource(tenantId,eventId,user.id,kind);
    if(req.method==="POST"){
      const body=await req.json().catch(()=>null);
      if(typeof body?.startAt!=="string"||typeof body.endAt!=="string"||
        Object.keys(body).some(k=>k!=="startAt"&&k!=="endAt"))
        return NextResponse.json({error:"Bitte nur Beginn und Ende angeben."},{status:400});
      const row=await requestEventMove(tenantId,user.id,s,new Date(body.startAt),new Date(body.endAt));
      return NextResponse.json({id:row.id,status:row.status},{status:202,headers});
    }
    const pending=await prisma.trainingMoveRequest.findFirst({where:{tenantId,sessionId:kind+":"+eventId,status:"PENDING"},
      select:{targetStart:true,targetEnd:true}});
    const local=(start:Date,end:Date)=>({date:isoToLocalDate(start,s.timezone),startsAt:isoToLocalTime(start,s.timezone),endsAt:isoToLocalTime(end,s.timezone)});
    const original=local(s.start,s.end);
    if(pending)return NextResponse.json({pending:local(pending.targetStart,pending.targetEnd),original,slots:[],people:0,resources:[]},{headers});
    const suggestions=await trainingSuggestions(tenantId,s,req.nextUrl.searchParams.get("days")==="7"?7:2);
    return NextResponse.json({...suggestions,original,timezone:s.timezone},{headers});
  }catch(error){return moveFailure(error)}
}
export {handle as GET,handle as POST};
