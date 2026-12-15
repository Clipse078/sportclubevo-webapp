import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { matchSource } from "@/lib/matchcenter/match-move-source";
import { trainingSuggestions } from "@/lib/training/training-availability";
import { moveFailure } from "@/lib/training/training-move-requests";
import { isoToLocalDate, isoToLocalTime } from "@/lib/planning-hub/planner-time";
import { prisma } from "@/lib/db/prisma";

export async function GET(req:NextRequest,{params}:{params:Promise<{matchId:string}>}){
  const user=(await auth())?.user;
  const tenantId=user?.activeTenantId;
  if(!tenantId||!user.id||(user.effectiveUserId&&user.effectiveUserId!==user.id))
    return NextResponse.json({error:"Kein Zugriff."},{status:403});
  const {matchId}=await params;
  const options={headers:{"Cache-Control":"private, no-store"}};
  try{
    const s=await matchSource(tenantId,matchId,user.id);
    const pending=await prisma.trainingMoveRequest.findFirst({where:{tenantId,sessionId:"match:"+matchId,status:"PENDING"},
      select:{targetStart:true,targetEnd:true}});
    const local=(start:Date,end:Date)=>({date:isoToLocalDate(start,s.timezone),startsAt:isoToLocalTime(start,s.timezone),endsAt:isoToLocalTime(end,s.timezone)});
    const original=local(s.start,s.end);
    if(pending)return NextResponse.json({pending:local(pending.targetStart,pending.targetEnd),original,slots:[],people:0,resources:[]},options);
    const suggestions=await trainingSuggestions(tenantId,s,req.nextUrl.searchParams.get("days")==="7"?7:2);
    return NextResponse.json({...suggestions,original,timezone:s.timezone},options);
  }catch(error){return moveFailure(error)}
}
