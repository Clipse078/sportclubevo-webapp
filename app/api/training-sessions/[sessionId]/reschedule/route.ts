import { sessionMoveOptions } from "@/lib/training/session-move-options";
import { NextRequest, NextResponse } from "next/server";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { trainingSource, MoveError } from "@/lib/training/training-availability";
import { requestMove, moveFailure } from "@/lib/training/training-move-requests";

type Params = { params: Promise<{ sessionId: string }> };

async function handle(request:NextRequest,{params}:Params) {
  const auth=await requireApiAnyPermission([PERMISSIONS.TRAININGS_MANAGE]);
  if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
  const tenantId=auth.session.user.activeTenantId;
  const actor=auth.session.user.effectiveUserId??auth.session.user.id;
  if(!tenantId||!actor||actor!==auth.session.user.id)return NextResponse.json({error:"Verein fehlt."},{status:403});
  const {sessionId}=await params;
  try {
    if(request.method==="GET"){
      const range=request.nextUrl.searchParams.get("days")==="7"?7:2;
      return NextResponse.json(await sessionMoveOptions(tenantId,sessionId,range),{
        headers:{"Cache-Control":"private, no-store"},
      });
    }
    const s=await trainingSource(tenantId,sessionId);
    const data=request.method==="DELETE"?null:await request.json().catch(()=>null);
    if(request.method!=="DELETE"&&!data)throw new MoveError("Datum und Uhrzeit fehlen.");
    const row=await requestMove(tenantId,actor,s,data,request.headers.get("x-sce-move")==="direct");
    if(row?.status==="DIRECT")return NextResponse.json({status:"DIRECT"});
    return NextResponse.json({status:"PENDING",message:"Anfrage beim Spielbetrieb eingereicht. Der bisherige Termin bleibt gültig."},{status:202});
  } catch(err){return moveFailure(err)}
}

export { handle as GET, handle as PATCH, handle as DELETE };
