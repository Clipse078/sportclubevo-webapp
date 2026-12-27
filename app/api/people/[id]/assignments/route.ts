/**
 * PERSONS-02: Person assignment management API.
 *
 * GET  /api/people/[id]/assignments  — list all assignments for a person
 * POST /api/people/[id]/assignments  — add a new PersonAssignment
 *
 * PersonAssignments use a DEDICATED PersonAssignment model — NOT OrgUnitMembership.
 * This ensures zero structural contamination of the org-unit visibility path
 * (loadOrgUnitIds / canAccessOrgUnit / canSeeEntity).
 *
 * CRITICAL ARCHITECTURAL INVARIANT:
 * Creating a PersonAssignment does NOT:
 * - create or modify UserRole
 * - create or modify TenantMembership
 * - grant RPERM permissions
 * - affect loadOrgUnitIds / canAccessOrgUnit
 * Assigning "Trainer/in" does not give the linked User any access rights.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireApiActiveTenantId } from "@/lib/tenants/active-tenant";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { PersonAssignmentError, personAssignmentFailure, runPersonAssignmentMutation } from "@/lib/people/person-assignment-mutations";
import { getPersonAssignments } from "@/lib/people/queries";
import { personAssignmentTenantWhere } from "@/lib/people/person-assignment-boundary";
import { PersonAssignmentStatus } from "@prisma/client";
import { assignmentFunctionKey, isPersonFunctionKey } from "@/lib/people/functions";

type RouteContext = { params: Promise<{ id: string }> };

/** Resolve person + enforce strict tenant isolation. */
async function resolveTenantPerson(personId: string, tenantId: string) {
  const person = await prisma.person.findUnique({
    where: { id: personId },
    select: { id: true, tenantId: true },
  });
  if (!person || person.tenantId !== tenantId) return null;
  return person;
}

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const access = await requireApiAnyPermission([
    PERMISSIONS.PEOPLE_VIEW,
    PERMISSIONS.PEOPLE_MANAGE,
  ]);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantResult = await requireApiActiveTenantId();
  if (!tenantResult.ok) {
    return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  }

  const { id } = await params;
  const person = await resolveTenantPerson(id, tenantResult.tenantId);
  if (!person) {
    return NextResponse.json({ error: "Person nicht gefunden." }, { status: 404 });
  }

  const assignments = await getPersonAssignments(id, tenantResult.tenantId);
  return NextResponse.json({ assignments }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const access = await requireApiPermission(PERMISSIONS.PEOPLE_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const tenantResult = await requireApiActiveTenantId();
  if (!tenantResult.ok) {
    return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  }
  const { tenantId } = tenantResult;

  const { id: personId } = await params;
  const parsed: unknown = await request.json().catch(() => null);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return NextResponse.json({ error: "Ungültige Eingabe." }, { status: 400 });
  }
  const body = parsed as Record<string, unknown>;

  const orgUnitId = String(body.orgUnitId ?? "").trim();
  const teamId = String(body.teamId ?? "").trim() || null;
  const seasonId = String(body.seasonId ?? "").trim() || null;
  const selectedKey = String(body.functionKey ?? "").trim() || null;
  const notes = String(body.notes ?? "").trim() || null;

  if (!orgUnitId) {
    return NextResponse.json({ error: "Organisationseinheit ist erforderlich." }, { status: 400 });
  }
  if (!selectedKey) {
    return NextResponse.json({ error: "Funktion ist erforderlich." }, { status: 400 });
  }
  if (!isPersonFunctionKey(selectedKey)) {
    return NextResponse.json({ error: "Ungültige Funktion." }, { status: 400 });
  }
  const functionKey = assignmentFunctionKey(selectedKey, body.customFunction);
  if (!functionKey) {
    return NextResponse.json({ error: "Bitte eine gültige Funktionsbezeichnung mit maximal 80 Zeichen eingeben." }, { status: 400 });
  }

  if (notes && notes.length > 1000) {
    return NextResponse.json({ error: "Notizen dürfen maximal 1000 Zeichen lang sein." }, { status: 400 });
  }

  const user = access.session.user;
  const identity = {
    tenantId,
    actorUserId: user.actorUserId ?? user.id,
    effectiveUserId: user.effectiveUserId ?? user.id,
  };
  try {
    const assignment = await runPersonAssignmentMutation(prisma, identity, async tx => {
      const person = await tx.person.findUnique({
        where: { id: personId }, select: { id: true, tenantId: true },
      });
      if (!person || person.tenantId !== tenantId) throw new PersonAssignmentError(404,"Person nicht gefunden.");

      // Preserve the established legacy/global unit and team compatibility.
      const orgUnit = await tx.orgUnit.findUnique({
        where: { id: orgUnitId }, select: { id: true, tenantId: true, status: true },
      });
      if (!orgUnit || orgUnit.status !== "ACTIVE" || (orgUnit.tenantId !== null && orgUnit.tenantId !== tenantId)) {
        throw new PersonAssignmentError(404,"Organisationseinheit nicht gefunden.");
      }
      if (teamId) {
        const team = await tx.team.findUnique({
          where: { id: teamId }, select: { id: true, tenantId: true, isActive: true },
        });
        if (!team || !team.isActive || (team.tenantId !== null && team.tenantId !== tenantId)) {
          throw new PersonAssignmentError(404,"Team nicht gefunden.");
        }
      }
      if (seasonId && !await tx.season.findUnique({ where: { id: seasonId }, select: { id: true } })) {
        throw new PersonAssignmentError(400,"Saison nicht gefunden.");
      }

      const duplicate = await tx.personAssignment.findFirst({
        where: {
          ...personAssignmentTenantWhere(tenantId),
          personId, orgUnitId, teamId, functionKey, seasonId,
          status: PersonAssignmentStatus.ACTIVE,
        }, select: { id: true },
      });
      if (duplicate) throw new PersonAssignmentError(409,"Diese Zuordnung existiert bereits für diese Person.");

      const result = await tx.personAssignment.create({
        data: { tenantId, personId, orgUnitId, teamId, seasonId, functionKey, status: PersonAssignmentStatus.ACTIVE, notes },
        select: {
          id: true, orgUnitId: true, teamId: true, seasonId: true, functionKey: true, status: true, notes:true,
          tenantId:true,createdAt:true,updatedAt:true,
          orgUnit: { select: { id: true, name: true, key: true } },
          team: { select: { id: true, name: true, shortName: true } },
          season: { select: { id: true, name: true, key: true } },
        },
      });
      await writeAuditRecord(tx, {
        ...identity, moduleKey: "persons", entityType: "PersonAssignment",
        entityId: result.id, action: "assignment_created",
        afterJson: { personId, orgUnitId, teamId, functionKey, seasonId, authSideEffect: "none" },
      });
      return result;
    });
    return NextResponse.json({ assignment }, { status: 201 });
  } catch (error) {
    const failure = personAssignmentFailure(error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}
