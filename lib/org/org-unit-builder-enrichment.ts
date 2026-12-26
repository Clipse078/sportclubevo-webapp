/**
 * Batched Organisation Builder enrichment — one load per page, no per-node hover fetching.
 */

import type { TeamCounts } from "./season-summary";
import { prisma } from "@/lib/db/prisma";
import type { OrgUnitStaffAssignmentInput } from "@/lib/org/org-unit-people";
import type { OrgUnitMembershipResponsibleInput } from "@/lib/org/org-unit-responsibility";

export type OrgUnitBuilderEnrichmentMap = Record<
  string,
  {
    primaryMemberships: OrgUnitMembershipResponsibleInput[];
    teamCount: number;
    secondaryTeamCount?: number;
    /** Unique persons with ACTIVE PersonAssignment in this OrgUnit. */
    staffCount: number;
    /** Active OrgUnitMembership rows (governance — not staff semantics). */
    membershipCount: number;
    staffAssignments: OrgUnitStaffAssignmentInput[];
  }
>;

export async function loadOrgUnitBuilderEnrichment(
  tenantId: string,
  orgUnitIds: string[],
  seasonCounts?: Promise<{byUnit:Map<string,TeamCounts>}>,
): Promise<OrgUnitBuilderEnrichmentMap> {
  if (orgUnitIds.length === 0) return {};

  const now = new Date();
  // A unit id is not a tenant or identity check. Scope both ends of each
  // relation, including the aggregate used in the inspector.
  const membershipScope = {
    tenantId,orgUnitId:{in:orgUnitIds},orgUnit:{tenantId},status:"ACTIVE" as const,
    AND:[
      {OR:[{startsAt:null},{startsAt:{lte:now}}]},
      {OR:[{endsAt:null},{endsAt:{gt:now}}]},
      {OR:[{personId:null},{person:{tenantId,isActive:true}}]},
      {OR:[{userId:null},{user:{isActive:true,tenantMemberships:{some:{tenantId,isActive:true}}}}]}
    ]
  };

  const [primaryMemberships, membershipGroups, teamGroups, assignmentRows] = await Promise.all([
    prisma.orgUnitMembership.findMany({
      where: {
        ...membershipScope,
        isPrimary: true,
      },
      orderBy: [{ createdAt: "asc" }],
      select: {
        id: true,
        orgUnitId: true,
        isPrimary: true,
        roleKey: true,
        user: {
          select: { id: true, firstName: true, lastName: true },
        },
        person: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            displayName: true,
            imageUrl: true,
            tenantId: true,
          },
        },
      },
    }),
    prisma.orgUnitMembership.groupBy({
      by: ["orgUnitId"],
      where: {
        ...membershipScope,
      },
      _count: { _all: true },
    }),
    seasonCounts ? [] : prisma.team.groupBy({
      by: ["orgUnitId"],
      where: {
        tenantId,
        orgUnitId: { in: orgUnitIds },
        isActive: true,
      },
      _count: { _all: true },
    }),
    prisma.personAssignment.findMany({
      where: {
        tenantId,
        orgUnitId: { in: orgUnitIds },
        status:"ACTIVE",
        orgUnit:{tenantId},person:{tenantId,isActive:true},
        OR:[{teamId:null},{team:{tenantId,isActive:true}}],
      },
      select: {
        id: true,
        orgUnitId: true,
        personId: true,
        functionKey: true,
        person: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            displayName: true,
            imageUrl: true,
            tenantId: true,
          },
        },
        team: {
          select: { id: true, name: true, shortName: true },
        },
      },
    }),
  ]);

  const seasonal = await seasonCounts;
  const teamCountByOrg = new Map<string, number>();
  for (const row of teamGroups) {
    if (row.orgUnitId) teamCountByOrg.set(row.orgUnitId, row._count._all);
  }

  const staffPersonIdsByOrg = new Map<string, Set<string>>();
  const assignmentsByOrg = new Map<string, OrgUnitStaffAssignmentInput[]>();
  for (const row of assignmentRows) {
    let set = staffPersonIdsByOrg.get(row.orgUnitId);
    if (!set) {
      set = new Set();
      staffPersonIdsByOrg.set(row.orgUnitId, set);
    }
    set.add(row.personId);

    const list = assignmentsByOrg.get(row.orgUnitId) ?? [];
    list.push({
      id: row.id,
      personId: row.personId,
      functionKey: row.functionKey,
      person: { ...row.person, imageUrl: row.person.tenantId === tenantId ? row.person.imageUrl : null },
      team: row.team,
    });
    assignmentsByOrg.set(row.orgUnitId, list);
  }

  const membershipCountByOrg = new Map<string, number>();
  for (const row of membershipGroups) {
    membershipCountByOrg.set(row.orgUnitId, row._count._all);
  }

  const membershipsByOrg = new Map<string, OrgUnitMembershipResponsibleInput[]>();
  for (const m of primaryMemberships) {
    const list = membershipsByOrg.get(m.orgUnitId) ?? [];
    list.push({
      id: m.id,
      isPrimary: m.isPrimary,
      roleKey: m.roleKey,
      user: m.user && {...m.user,email:null},
      person: m.person && { ...m.person, email:null, imageUrl: m.person.tenantId === tenantId ? m.person.imageUrl : null },
    });
    membershipsByOrg.set(m.orgUnitId, list);
  }

  const result: OrgUnitBuilderEnrichmentMap = {};
  for (const id of orgUnitIds) {
    result[id] = {
      primaryMemberships: membershipsByOrg.get(id) ?? [],
      teamCount: seasonal?.byUnit.get(id)?.primary ?? teamCountByOrg.get(id) ?? 0,
      secondaryTeamCount: seasonal?.byUnit.get(id)?.secondary ?? 0,
      staffCount: staffPersonIdsByOrg.get(id)?.size ?? 0,
      membershipCount: membershipCountByOrg.get(id) ?? 0,
      staffAssignments: assignmentsByOrg.get(id) ?? [],
    };
  }
  return result;
}
