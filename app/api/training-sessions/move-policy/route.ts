import { NextRequest,NextResponse } from "next/server";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import { canSetMovePolicy } from "@/lib/training/move-policy-admin";
import { defaults,validPolicy } from "@/lib/training/move-policy";

export async function PUT(req:NextRequest){
  const access=await requireApiAnyPermission([PERMISSIONS.ROLES_MANAGE]);
  if(!access.ok)return NextResponse.json({error:access.error},{status:access.status});
  const {id,activeTenantId:tenantId,effectiveUserId}=access.session.user;
  if(!tenantId||!id||(effectiveUserId&&effectiveUserId!==id)||!await canSetMovePolicy(tenantId,id))
    return NextResponse.json({error:"Keine Berechtigung."},{status:403});
  const data=await req.json().catch(()=>null);
  if(!validPolicy(data))return NextResponse.json({error:"Ungültige Einstellungen."},{status:400});
  const saved=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id=${tenantId} FOR UPDATE`;
    const before=await tx.tenantMovePolicy.findUnique({where:{tenantId}})??defaults;
    if(before.revision!==data.revision)return null;
    const next={...data,revision:before.revision+1};
    await tx.tenantMovePolicy.upsert({where:{tenantId},create:{tenantId,...next},update:next});
    await tx.auditLog.create({data:{actorUserId:id,tenantId,moduleKey:"spielbetrieb",entityType:"TenantMovePolicy",
      entityId:tenantId,action:"MOVE_POLICY_CHANGED",beforeJson:JSON.parse(JSON.stringify(before)),afterJson:next}});
    return next;
  });
  return saved?NextResponse.json(saved):NextResponse.json({error:"Einstellungen wurden geändert. Bitte neu laden."},{status:409});
}
