/**
 * PERSONS-02: Single PersonAssignment management.
 * PATCH updates an organisational label; DELETE removes only that assignment.
 * No OrgUnitMembership, TenantMembership or UserRole changes.
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiActiveTenantId } from "@/lib/tenants/active-tenant";
import { personAssignmentTenantWhere } from "@/lib/people/person-assignment-boundary";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { PersonAssignmentStatus, type Prisma } from "@prisma/client";
import { assignmentFunctionKey, isPersonFunctionKey } from "@/lib/people/functions";
import { PersonAssignmentError, personAssignmentFailure, runPersonAssignmentMutation } from "@/lib/people/person-assignment-mutations";

type RouteContext = { params: Promise<{ id: string; assignmentId: string }> };

async function resolveAssignment(tx: Prisma.TransactionClient, personId: string, assignmentId: string, tenantId: string) {
  const assignment = await tx.personAssignment.findFirst({
    where: { id: assignmentId, personId, ...personAssignmentTenantWhere(tenantId) },
    select: {
      id: true, personId: true, orgUnitId: true, teamId: true, seasonId: true,
      functionKey: true, status: true, updatedAt: true, tenantId: true,
    },
  });
  if (!assignment) throw new PersonAssignmentError(404,"Zuordnung nicht gefunden.");
  return assignment;
}

// New clients bind an edit/remove to the version they displayed. Older callers
// keep the existing contract and still get a serializable current-row check.
function assertVersion(version: unknown, current: Date) {
  if (version === undefined || version === null) return;
  if (typeof version !== "string" || version !== current.toISOString()) {
    throw new PersonAssignmentError(409,"Zuordnung wurde zwischenzeitlich geändert. Bitte neu laden.");
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.PEOPLE_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const tenantResult = await requireApiActiveTenantId();
  if (!tenantResult.ok) return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  const {tenantId}=tenantResult;
  const { id: personId, assignmentId } = await params;
  const user=access.session.user;
  const identity={tenantId,actorUserId:user.actorUserId??user.id,effectiveUserId:user.effectiveUserId??user.id};

  const parsed:unknown=await request.json().catch(()=>null);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return NextResponse.json({error:"Ungültige Eingabe."},{status:400});
  }
  const body=parsed as Record<string,unknown>;
  const selectedKey=String(body.functionKey??"").trim()||null;
  const notes=String(body.notes??"").trim()||null;
  const statusRaw=String(body.status??"").trim();
  if (selectedKey && !isPersonFunctionKey(selectedKey)) return NextResponse.json({error:"Ungültige Funktion."},{status:400});
  const functionKey=assignmentFunctionKey(selectedKey,body.customFunction);
  if (selectedKey && !functionKey) return NextResponse.json({error:"Bitte eine gültige Funktionsbezeichnung mit maximal 80 Zeichen eingeben."},{status:400});
  if (body.status !== undefined && !(Object.values(PersonAssignmentStatus) as string[]).includes(statusRaw)) {
    return NextResponse.json({error:"Ungültiger Status."},{status:400});
  }
  if (notes && notes.length>1000) return NextResponse.json({error:"Notizen dürfen maximal 1000 Zeichen lang sein."},{status:400});

  try {
    const updated=await runPersonAssignmentMutation(prisma,identity,async tx=>{
      const old=await resolveAssignment(tx,personId,assignmentId,tenantId);
      assertVersion(body.expectedVersion,old.updatedAt);
      const status=(statusRaw || old.status) as PersonAssignmentStatus;
      const nextFunction=functionKey || old.functionKey;
      // Reject duplicates on function changes and reactivation, not merely on create.
      if (status===PersonAssignmentStatus.ACTIVE && (old.status!==status || old.functionKey!==nextFunction)) {
        const duplicate=await tx.personAssignment.findFirst({
          where:{...personAssignmentTenantWhere(tenantId),id:{not:assignmentId},personId,
            orgUnitId:old.orgUnitId,teamId:old.teamId,seasonId:old.seasonId,functionKey:nextFunction,status},
          select:{id:true},
        });
        if (duplicate) throw new PersonAssignmentError(409,"Diese Zuordnung existiert bereits für diese Person.");
      }
      const result=await tx.personAssignment.update({
        where:{id:assignmentId,personId,...personAssignmentTenantWhere(tenantId),updatedAt:old.updatedAt},
        data:{functionKey:nextFunction,status,...(body.notes!==undefined?{notes}:{})},
        select:{
          id:true,orgUnitId:true,teamId:true,seasonId:true,functionKey:true,status:true,notes:true,
          tenantId:true,createdAt:true,updatedAt:true,
          orgUnit:{select:{id:true,name:true,key:true}},
          team:{select:{id:true,name:true,shortName:true}},
          season:{select:{id:true,name:true,key:true}},
        },
      });
      await writeAuditRecord(tx,{...identity,moduleKey:"persons",entityType:"PersonAssignment",entityId:assignmentId,
        action:"assignment_updated",beforeJson:{functionKey:old.functionKey,status:old.status},
        afterJson:{functionKey:nextFunction,status,authSideEffect:"none"}});
      return result;
    });
    return NextResponse.json({assignment:updated});
  } catch(error) {
    const failure=personAssignmentFailure(error);
    return NextResponse.json({error:failure.error},{status:failure.status});
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const access=await requireApiPermission(PERMISSIONS.PEOPLE_MANAGE);
  if (!access.ok) return NextResponse.json({error:access.error},{status:access.status});
  const tenantResult=await requireApiActiveTenantId();
  if (!tenantResult.ok) return NextResponse.json({error:tenantResult.error},{status:tenantResult.status});
  const {tenantId}=tenantResult;
  const {id:personId,assignmentId}=await params;
  const user=access.session.user;
  const identity={tenantId,actorUserId:user.actorUserId??user.id,effectiveUserId:user.effectiveUserId??user.id};
  try {
    await runPersonAssignmentMutation(prisma,identity,async tx=>{
      const old=await resolveAssignment(tx,personId,assignmentId,tenantId);
      assertVersion(request.nextUrl.searchParams.get("version"),old.updatedAt);
      await tx.personAssignment.delete({
        where:{id:assignmentId,personId,...personAssignmentTenantWhere(tenantId),updatedAt:old.updatedAt},
      });
      await writeAuditRecord(tx,{...identity,moduleKey:"persons",entityType:"PersonAssignment",entityId:assignmentId,
        action:"assignment_deleted",beforeJson:{personId,orgUnitId:old.orgUnitId,teamId:old.teamId,functionKey:old.functionKey,authSideEffect:"none"}});
    });
    return NextResponse.json({message:"Zuordnung wurde entfernt."});
  } catch(error){
    const failure=personAssignmentFailure(error);
    return NextResponse.json({error:failure.error},{status:failure.status});
  }
}
