/**
 * PERSON-UX-09 — Person-domain squad membership removal.
 *
 * DELETE /api/people/[id]/squad-memberships/[squadMemberId]
 *
 * Removes a PlayerSquadMember record via the Person workspace.
 * Auth: people.manage permission (person-domain authority).
 * Tenant isolation: target Person and squad membership must belong to the
 * caller's active tenant.
 *
 * Invariants preserved:
 *   - Only this one PlayerSquadMember record is deleted.
 *   - The Person record is never deleted.
 *   - Other squad/trainer memberships remain untouched.
 *   - Historical records for other seasons remain.
 *   - The underlying PlayerSquadMember must belong to the given personId.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { requireApiActiveTenantId } from "@/lib/tenants/active-tenant";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { assertPersonAssignmentVersion, PersonAssignmentError, personAssignmentFailure, runPersonAssignmentMutation } from "@/lib/people/person-assignment-mutations";
import { readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";

type Context = { params: Promise<{ id: string; squadMemberId: string }> };

export async function DELETE(request: NextRequest, { params }: Context) {
  const access = await requireApiPermission(PERMISSIONS.PEOPLE_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const tenantResult = await requireApiActiveTenantId();
  if (!tenantResult.ok) return NextResponse.json({ error: tenantResult.error }, { status: tenantResult.status });
  const { tenantId } = tenantResult;
  const { id: personId, squadMemberId } = await params;
  const user = access.session.user;
  const identity = { tenantId, actorUserId: user.actorUserId ?? user.id, effectiveUserId: user.effectiveUserId ?? user.id };

  try {
    const member = await runPersonAssignmentMutation(prisma, identity, async tx => {
      const person = await tx.person.findFirst({ where: { id: personId, tenantId }, select: { id: true } });
      if (!person) throw new PersonAssignmentError(404, "Person nicht gefunden.");
      const where = {
        id: squadMemberId, personId, person: { tenantId }, teamSeason: { team: { tenantId } },
      };
      const row = await tx.playerSquadMember.findFirst({
        where,
        select: {
          id: true, personId: true, teamSeasonId: true, status: true, updatedAt: true,
          teamSeason: {
            select: { team: { select: { id: true, name: true } }, season: { select: { id: true, name: true } } },
          },
        },
      });
      if (!row) throw new PersonAssignmentError(404, "Kader-Eintrag nicht gefunden.");
      assertPersonAssignmentVersion(request.nextUrl.searchParams.get("version"), row.updatedAt);
      // A legacy person-page removal must not erase a reviewed primary team or
      // its history. The organisation's reviewed end/transfer workflow handles it.
      if (await supportsRosterPrimary(tx)) {
        const [primary] = await readRosterPrimaries(tx, { tenantId, seasonId: row.teamSeason.season.id }, [personId]);
        if (primary?.teamSeasonId === row.teamSeasonId) {
          throw new PersonAssignmentError(409, "Hauptteam in der Vereinsorganisation → Struktur → Kader mit Vorschau beenden oder wechseln.");
        }
      }
      await tx.playerSquadMember.delete({ where: { ...where, updatedAt: row.updatedAt } });
      await writeAuditRecord(tx, {
        ...identity, moduleKey: "people", entityType: "PlayerSquadMember", entityId: row.id,
        action: "squad_membership_removed_from_person_workspace",
        beforeJson: { personId, teamSeasonId: row.teamSeasonId, status: row.status },
        metadataJson: { personId, teamId: row.teamSeason.team.id, seasonId: row.teamSeason.season.id },
      });
      return row;
    });
    return NextResponse.json({
      message: `Spieler-Zuordnung zu ${member.teamSeason.team.name} (${member.teamSeason.season.name}) wurde entfernt.`,
    });
  } catch (error) {
    const failure = personAssignmentFailure(error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}
