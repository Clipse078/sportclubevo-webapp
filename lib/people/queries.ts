/**
 * People query helpers — server-only.
 *
 * PERSONS-01/02-C1: Updated to use dedicated PersonAssignment model.
 * Person.tenantId is now NOT NULL — all queries require exact tenantId.
 */

import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { PersonAssignmentStatus, type Prisma } from "@prisma/client";
import { personAssignmentTenantWhere, personMembershipTenantWhere } from "./person-assignment-boundary";

// ── Shared select shapes ──────────────────────────────────────────────────────

const PERSON_ASSIGNMENT_SELECT = {
  id: true,
  orgUnitId: true,
  teamId: true,
  seasonId: true,
  functionKey: true,
  status: true,
  notes: true,
  orgUnit: { select: { id: true, name: true, key: true } },
  team: { select: { id: true, name: true, shortName: true } },
  season: { select: { id: true, name: true, key: true } },
} as const;

// ── Directory list ────────────────────────────────────────────────────────────

export type PersonListFilter = {
  query?: string;
  orgUnitId?: string;
  teamId?: string;
  functionKey?: string;
  status?: "active" | "inactive";
  quickFilter?: "spieler" | "trainer_staff" | "vereinsleitung" | "freiwillige" | "ohne_zuordnung";
};

import { PERSON_FUNCTION_GROUPS, PERSON_FUNCTIONS, DIRECTORY_STAFF_FUNCTION_KEYS } from "./functions";


/** The directory only needs display and filter fields. Keep the full API contract separate. */
import { clubLabelSelect, mapClubLabels } from "./directory-labels";
import { DIRECTORY_PAGE_SIZE } from "./directory-window";

type DirectoryRowsOptions = {
  ids?: readonly string[];
  db?: Pick<Prisma.TransactionClient, "person">;
};
export async function getPersonDirectoryRows(tenantId: string, day?:string, includeContact = false, includeImages = true, options:DirectoryRowsOptions = {}) {
  if (!tenantId) throw Error("Tenant required");
  if (options.ids !== undefined && (options.ids.length > DIRECTORY_PAGE_SIZE || options.ids.some(id => typeof id !== "string" || !id))) throw Error("Invalid directory page IDs");
  if (options.ids?.length === 0) return [];
  const db = options.db ?? prisma;
  const rows = await db.person.findMany({
    where: { tenantId, ...(options.ids ? { id: { in: [...new Set(options.ids)] } } : {}) },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    select: directoryRowSelect(tenantId,day ?? new Date().toISOString().slice(0,10),includeContact,includeImages),
  });
  return mapDirectoryRows(tenantId,rows,includeContact,includeImages);
}

function directoryRowSelect(tenantId:string,day:string,includeContact:boolean,includeImages:boolean) {
  const currentTeamSeason = {
    team: { tenantId, isActive: true },
    ...currentTeamSeasonWhere(),
    status: "ACTIVE",
  } as const;
  const teamSeason = { select: { team: PERSON_ASSIGNMENT_SELECT.team, season:{select:{name:true}} } } as const;
  const labels = clubLabelSelect(tenantId,day);
  return {
      ...labels,
      personMemberships: {...labels.personMemberships,orderBy:{id:"asc"}},
      isTrainer:true,
      trainerTeamMembers:{where:{teamSeason:currentTeamSeason,status:"ACTIVE"},select:{id:true},orderBy:{id:"asc"},take:1},
      displayName: true, firstName: true, lastName: true,
      // Contact search and display are a separate, explicit tenant-wide grant.
      email: includeContact, imageUrl: includeImages, isActive: true,
      playerSquadMembers: {
        where: { teamSeason: currentTeamSeason, status: { in: ["ACTIVE", "INJURED", "ABSENT"] } },
        orderBy: { id: "asc" }, select: { id: true, teamSeason },
      },
      staffAssignments: {
        where: { teamSeason: currentTeamSeason },
        orderBy: { id: "asc" }, select: { id: true, role: true, teamSeason },
      },
      personAssignments: {
        where: { ...personAssignmentTenantWhere(tenantId), status: PersonAssignmentStatus.ACTIVE, AND:[{OR:[{seasonId:null},{season:{isActive:true}}]}] },
        orderBy: { id: "asc" },
        select: {
          id: true, functionKey: true, status: true, season:{select:{name:true}},
          orgUnit: { select: { id: true, name: true } },
          team: { select: { id: true, name: true, shortName: true } },
        },
      },
    } satisfies Prisma.PersonSelect;
}

export type DirectoryRowSource = Prisma.PersonGetPayload<{select:ReturnType<typeof directoryRowSelect>}>;

/** Both the Prisma search and the bounded SQL page use the same label and assignment mapper. */
export function mapDirectoryRows(tenantId:string,rows:DirectoryRowSource[],includeContact:boolean,includeImages:boolean) {
  const labels=mapClubLabels(tenantId,rows);
  return rows.map(person => {
    // Team-only rows have no organisational unit. Keep these projections out of write APIs.
    type Assignment = (typeof person.personAssignments)[number];
    const assignments: (Omit<Assignment, "orgUnit"|"season"> & { orgUnit: Assignment["orgUnit"] | null; season?: Assignment["season"] })[] =
      [...person.personAssignments];
    const addTeamRole = (
      id: string,
      functionKey: string,
      team: NonNullable<Assignment["team"]>, season: NonNullable<Assignment["season"]>,
    ) => {
      if (assignments.some(a => a.team?.id === team.id && a.functionKey === functionKey)) return;
      assignments.push({ id, functionKey, team, orgUnit: null, season, status: PersonAssignmentStatus.ACTIVE });
    };
    for (const squad of person.playerSquadMembers) {
      addTeamRole("squad:" + squad.id, PERSON_FUNCTIONS.PLAYER, squad.teamSeason.team,squad.teamSeason.season);
    }
    for (const staff of person.staffAssignments) {
      addTeamRole("staff:" + staff.id, DIRECTORY_STAFF_FUNCTION_KEYS[staff.role], staff.teamSeason.team,staff.teamSeason.season);
    }
    return {
      id: person.id,
      club:labels.get(person.id),
      trainerProfile:person.isTrainer||person.trainerTeamMembers.length>0,
      name: person.displayName || person.firstName + " " + person.lastName,
      email: includeContact ? person.email ?? null : null,
      imageUrl: includeImages ? person.imageUrl ?? null : null,
      isActive: person.isActive,
      assignments,
    };
  });
}

type DirectoryResult = Awaited<ReturnType<typeof getPersonDirectoryRows>>[number];
export type PersonDirectoryRow = Omit<DirectoryResult,"club"|"trainerProfile"> & Partial<Pick<DirectoryResult,"club"|"trainerProfile">>;

export async function getPersonsForDirectory(tenantId: string, filter: PersonListFilter = {}) {
  const { query, orgUnitId, teamId, functionKey, status, quickFilter } = filter;

  // Build function key set for quick filters
  let functionKeys: string[] | null = null;
  if (quickFilter === "spieler") {
    functionKeys = [...PERSON_FUNCTION_GROUPS.SPIELER];
  } else if (quickFilter === "trainer_staff") {
    functionKeys = [...PERSON_FUNCTION_GROUPS.TRAINER_STAFF];
  } else if (quickFilter === "vereinsleitung") {
    functionKeys = [...PERSON_FUNCTION_GROUPS.VEREINSLEITUNG];
  } else if (quickFilter === "freiwillige") {
    functionKeys = [...PERSON_FUNCTION_GROUPS.FREIWILLIGE];
  } else if (functionKey) {
    functionKeys = [functionKey];
  }

  const persons = await prisma.person.findMany({
    where: {
      tenantId, // strict tenant isolation — no null fallback
      ...(status === "active" ? { isActive: true } : {}),
      ...(status === "inactive" ? { isActive: false } : {}),
      ...(query ? {
        OR: [
          { firstName: { contains: query, mode: "insensitive" as const } },
          { lastName: { contains: query, mode: "insensitive" as const } },
          { email: { contains: query, mode: "insensitive" as const } },
          { displayName: { contains: query, mode: "insensitive" as const } },
        ],
      } : {}),
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      firstName: true,
      lastName: true,
      displayName: true,
      email: true,
      phone: true,
      imageUrl: true,
      isActive: true,
      isPlayer: true,
      isTrainer: true,
      personAssignments: {
        where: {
          ...personAssignmentTenantWhere(tenantId),
          status: PersonAssignmentStatus.ACTIVE,
          ...(orgUnitId ? { orgUnitId } : {}),
          ...(teamId ? { teamId } : {}),
          ...(functionKeys ? { functionKey: { in: functionKeys } } : {}),
        },
        select: PERSON_ASSIGNMENT_SELECT,
      },
    },
  });

  // Post-filter: when scoped filters are active, only include persons with matching assignments
  const filtered = persons.filter((p) => {
    if (quickFilter === "ohne_zuordnung") {
      return p.personAssignments.length === 0;
    }
    if (orgUnitId || teamId || functionKeys) {
      return p.personAssignments.length > 0;
    }
    return true;
  });

  return filtered.map((p) => ({
    id: p.id,
    name: p.displayName || `${p.firstName} ${p.lastName}`,
    firstName: p.firstName,
    lastName: p.lastName,
    email: p.email,
    phone: p.phone,
    imageUrl: p.imageUrl,
    isActive: p.isActive,
    isPlayer: p.isPlayer,
    isTrainer: p.isTrainer,
    assignments: p.personAssignments,
  }));
}

// ── Legacy (non-tenant-scoped, for backward compat with older code) ───────────

export async function getPersons() {
  const persons = await prisma.person.findMany({
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true,
      firstName: true,
      lastName: true,
      displayName: true,
      email: true,
      phone: true,
      imageUrl: true,
      isActive: true,
      isPlayer: true,
      isTrainer: true,
    },
  });

  return persons.map((p) => ({
    id: p.id,
    name: p.displayName || `${p.firstName} ${p.lastName}`,
    email: p.email,
    phone: p.phone,
    imageUrl: p.imageUrl,
    isActive: p.isActive,
    isPlayer: p.isPlayer,
    isTrainer: p.isTrainer,
  }));
}

// ── Detail ─────────────────────────────────────────────────────────────────

const PERSON_DETAIL_SELECT = {
      id: true,
      firstName: true,
      lastName: true,
      displayName: true,
      email: true,
      phone: true,
      dateOfBirth: true,
      gender: true,
      nationality: true,
      notes: true,
      imageUrl: true,
      isActive: true,
      isPlayer: true,
      isTrainer: true,
      // PERSON-UX-07: standard capacity flags
      isFunctionary: true,
      isVolunteer: true,
      isReferee: true,
      isSponsorContact: true,
      customFunctions: true,
      tenantId: true,
      createdAt: true,
      updatedAt: true,
      // Address fields
      street: true,
      houseNumber: true,
      postalCode: true,
      city: true,
      country: true,
      // Guardian fields
      guardianFirstName: true,
      guardianLastName: true,
      guardianEmail: true,
      guardianPhone: true,
      // ADMIN-MASTERDATA-UX-01: canonical, explicit Person <-> User link
      userId: true,
      user: {
        select: { id: true, email: true, isActive: true },
      },
} as const;

export async function getPersonById(id: string) {
  return prisma.person.findUnique({
    where: { id },
    select: PERSON_DETAIL_SELECT,
  });
}

export async function getPersonByIdForTenant(
  id: string,
  tenantId: string,
) {
  return prisma.person.findFirst({
    where: { id, tenantId },
    select: PERSON_DETAIL_SELECT,
  });
}

// ── Assignments ───────────────────────────────────────────────────────────────

export async function getPersonAssignments(personId: string, tenantId: string) {
  return prisma.personAssignment.findMany({
    where: { personId, ...personAssignmentTenantWhere(tenantId) },
    orderBy: [
      { status: "asc" },
      { orgUnit: { name: "asc" } },
      { createdAt: "asc" },
    ],
    select: {
      ...PERSON_ASSIGNMENT_SELECT,
      tenantId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

// ── OrgUnit + Team + Season options for pickers ───────────────────────────────

export async function getOrgUnitsForTenant(tenantId: string) {
  return prisma.orgUnit.findMany({
    where: {
      OR: [{ tenantId }, { tenantId: null }],
      status: "ACTIVE",
    },
    orderBy: [{ level: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      key: true,
      type: true,
      level: true,
      parentId: true,
    },
  });
}

export async function getTeamsForTenant(tenantId: string) {
  return prisma.team.findMany({
    where: {
      OR: [{ tenantId }, { tenantId: null }],
      isActive: true,
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      shortName: true,
      orgUnitId: true,
      teamSeasons: {
        where: {
          season: { isActive: true },
        },
        select: {
          id: true,
          seasonId: true,
          orgUnits: {
            select: { orgUnitId: true },
          },
        },
        take: 1,
      },
    },
  });
}

// The season catalogue is global. Preserve the tenant-facing caller contract.
export const getActiveSeasonForTenant: (tenantId: string) => ReturnType<typeof readGlobalActiveSeason> = readGlobalActiveSeason;
async function readGlobalActiveSeason() {
  return prisma.season.findFirst({
    where: { isActive: true },
    select: { id: true, name: true, key: true },
  });
}

// ── Duplicate awareness ──────────────────────────────────────────────────────

export async function findDuplicateCandidates(
  tenantId: string,
  firstName: string,
  lastName: string,
  email?: string | null,
): Promise<Array<{ id: string; name: string; email: string | null }>> {
  const nameCondition = {
    firstName: { equals: firstName, mode: "insensitive" as const },
    lastName: { equals: lastName, mode: "insensitive" as const },
  };

  const conditions = email
    ? [nameCondition, { email: { equals: email, mode: "insensitive" as const } }]
    : [nameCondition];

  const candidates = await prisma.person.findMany({
    where: {
      tenantId, // strict tenant isolation
      OR: conditions,
    },
    select: { id: true, firstName: true, lastName: true, displayName: true, email: true },
    take: 5,
  });

  return candidates.map((c) => ({
    id: c.id,
    name: c.displayName || `${c.firstName} ${c.lastName}`,
    email: c.email,
  }));
}

// ── User linking ─────────────────────────────────────────────────────────────

/**
 * DASHBOARD-SHELL-UX-01-C1 — resolves the first name of the Person canonically
 * linked to a User.
 */
export async function getPersonFirstNameByUserId(userId: string): Promise<string | null> {
  const person = await prisma.person.findUnique({
    where: { userId },
    select: { firstName: true },
  });
  return person?.firstName?.trim() || null;
}

/**
 * DASHBOARD-SHELL-UX-01-C2 — resolves the full name of the Person canonically
 * linked to a User.
 */
export async function getPersonNameByUserId(
  userId: string,
): Promise<{ firstName: string; lastName: string } | null> {
  const person = await prisma.person.findUnique({
    where: { userId },
    select: { firstName: true, lastName: true },
  });
  const firstName = person?.firstName?.trim();
  if (!firstName) return null;
  return { firstName, lastName: person?.lastName?.trim() || "" };
}

/**
 * Returns the linked Person's name AND imageUrl for a given userId.
 * Used by the admin shell layout to display the correct avatar everywhere.
 */
export async function getPersonProfileByUserId(
  userId: string,
  tenantId?: string,
): Promise<{ firstName: string; lastName: string; imageUrl: string | null } | null> {
  const person = await prisma.person.findUnique({
    where: { userId, tenantId },
    select: { firstName: true, lastName: true, imageUrl: true },
  });
  const firstName = person?.firstName?.trim();
  if (!firstName) return null;
  return {
    firstName,
    lastName: person?.lastName?.trim() || "",
    imageUrl: person?.imageUrl ?? null,
  };
}

// ── Squad / trainer memberships (for Person 360° workspace) ──────────────────

/**
 * PERSON-UX-01: Returns all PlayerSquadMember records for this person,
 * ordered by season start date desc (most recent first).
 *
 * Season-trustworthiness: PlayerSquadMember → TeamSeason → Season is a fully
 * persisted historical chain. Each squad membership record is its own row and
 * does NOT disappear when the current season changes.
 */
export async function getPersonSquadMemberships(personId: string, tenantId: string) {
  return prisma.playerSquadMember.findMany({
    where: {
      personId,
      person: { tenantId },
      teamSeason: { team: { tenantId } },
    },
    orderBy: [{ teamSeason: { season: { startDate: "desc" } } }],
    select: {
      id: true,
      updatedAt: true,
      status: true,
      shirtNumber: true,
      positionLabel: true,
      isCaptain: true,
      isViceCaptain: true,
      remarks: true,
      teamSeason: {
        select: {
          id: true,
          displayName: true,
          shortName: true,
          participationType: true,
          team: { select: { id: true, name: true, shortName: true } },
          season: { select: { id: true, name: true, key: true, isActive: true, startDate: true, endDate: true } },
        },
      },
    },
  });
}

/**
 * PERSON-UX-01: Returns all TrainerTeamMember records for this person,
 * ordered by season start date desc (most recent first).
 */
export async function getPersonTrainerMemberships(personId: string, tenantId: string) {
  return prisma.trainerTeamMember.findMany({
    where: {
      personId,
      person: { tenantId },
      teamSeason: { team: { tenantId } },
    },
    orderBy: [{ teamSeason: { season: { startDate: "desc" } } }],
    select: {
      id: true,
      updatedAt: true,
      status: true,
      roleLabel: true,
      remarks: true,
      teamSeason: {
        select: {
          id: true,
          displayName: true,
          shortName: true,
          team: { select: { id: true, name: true, shortName: true } },
          season: { select: { id: true, name: true, key: true, isActive: true, startDate: true, endDate: true } },
        },
      },
    },
  });
}

// ── Club memberships (PERSON-UX-04) ──────────────────────────────────────────

/**
 * PERSON-UX-04: Returns all PersonMembership records for this person,
 * ordered newest first (most recent startsAt desc).
 *
 * Historical records are returned permanently — ENDED memberships remain
 * visible. The caller is responsible for distinguishing current vs historical.
 */
export async function getPersonMemberships(personId: string, tenantId: string) {
  return prisma.personMembership.findMany({
    where: { personId, ...personMembershipTenantWhere(tenantId) },
    orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      tenantId: true,
      personId: true,
      membershipType: true,
      category: { select: { id: true, name: true, colorHex: true, legacyType: true, archivedAt: true } },
      status: true,
      memberNumber: true,
      startsAt: true,
      endsAt: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

// ── PERSON-UX-05/06: Assessment queries ──────────────────────────────────────

/**
 * Returns all development assessments for a person, newest first.
 * Includes full rating list with criterion snapshots.
 * PERSON-UX-06: Includes ratingModeSnapshot, rawValue, rawLabelSnapshot.
 * Caller is responsible for verifying read authorization before calling.
 */
export async function getPersonAssessments(personId: string, tenantId: string) {
  return prisma.developmentAssessment.findMany({
    where: { personId, tenantId },
    orderBy: [{ assessedAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      tenantId: true,
      personId: true,
      seasonId: true,
      teamSeasonId: true,
      assessedAt: true,
      assessorUserId: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
      season: { select: { id: true, name: true, key: true, isActive: true } },
      teamSeason: {
        select: {
          id: true,
          team: { select: { id: true, name: true, shortName: true } },
        },
      },
      assessor: { select: { id: true, firstName: true, lastName: true } },
      ratings: {
        select: {
          id: true,
          criterionId: true,
          normalizedScore: true,
          criterionNameSnapshot: true,
          criterionCategorySnapshot: true,
          ratingModeSnapshot: true,
          rawValue: true,
          rawLabelSnapshot: true,
          comment: true,
          createdAt: true,
        },
        orderBy: [
          { criterionCategorySnapshot: "asc" },
          { criterionNameSnapshot: "asc" },
        ],
      },
    },
  });
}

/**
 * Returns active DevelopmentCriteria for a tenant, sorted for display.
 * Used when populating assessment create/edit forms.
 * PERSON-UX-06: Includes ratingMode, qualitativeLabels, benchmark flags.
 */
export async function getTenantActiveCriteria(tenantId: string) {
  return prisma.developmentCriterion.findMany({
    where: { tenantId, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      sortOrder: true,
      ratingMode: true,
      qualitativeLabels: true,
      showTeamBenchmark: true,
      showJahrgangBenchmark: true,
    },
  });
}

/**
 * Returns ALL (active + inactive) DevelopmentCriteria for a tenant.
 * Used in admin criterion management.
 * PERSON-UX-06: Includes ratingMode, qualitativeLabels, benchmark flags.
 */
export async function getTenantAllCriteria(tenantId: string) {
  return prisma.developmentCriterion.findMany({
    where: { tenantId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      sortOrder: true,
      isActive: true,
      ratingMode: true,
      qualitativeLabels: true,
      showTeamBenchmark: true,
      showJahrgangBenchmark: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

// ── PersonDocument ─────────────────────────────────────────────────────────
// PERSON-UX-07: server-side pre-fetch for the Dokumente tab.
// Only called when viewer holds people.private_documents.view.
// storageKey and storageUrl are NOT returned here; those fields
// are only accessed internally by the document service.

export async function getPersonDocuments(personId: string, tenantId: string) {
  return prisma.personDocument.findMany({
    where: { personId, tenantId },
    orderBy: [{ category: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      personId: true,
      tenantId: true,
      category: true,
      title: true,
      originalFilename: true,
      mimeType: true,
      sizeBytes: true,
      issueDate: true,
      expiryDate: true,
      notes: true,
      uploadedByUserId: true,
      createdAt: true,
      updatedAt: true,
      // storageKey and storageUrl intentionally excluded — never sent to client
    },
  });
}

export type PersonListItem = Awaited<ReturnType<typeof getPersons>>[number];
type LoadedPersonDetail = NonNullable<Awaited<ReturnType<typeof getPersonById>>>;
// Older fixtures and minimal DTOs may predate the optional field.
export type PersonDetail = Omit<LoadedPersonDetail, "gender" | "nationality"> & { gender?: string | null; nationality?: string | null };
export type PersonDirectoryItem = Awaited<ReturnType<typeof getPersonsForDirectory>>[number];
export type PersonAssignment = Awaited<ReturnType<typeof getPersonAssignments>>[number];
export type PersonSquadMembership = Awaited<ReturnType<typeof getPersonSquadMemberships>>[number] & {
  /** Present only after the canonical roster-read authority and migration checks. */
  rosterPlacement?: "primary" | "additional";
};
export type PersonTrainerMembership = Awaited<ReturnType<typeof getPersonTrainerMemberships>>[number];
type MembershipRecordWithCategory = Awaited<ReturnType<typeof getPersonMemberships>>[number];
/** Optional at legacy fixture/client boundaries; the canonical query always includes it. */
export type PersonMembershipRecord = Omit<MembershipRecordWithCategory, "category"> & { category?: MembershipRecordWithCategory["category"] };
export type PersonAssessmentRecord = Awaited<ReturnType<typeof getPersonAssessments>>[number];
export type PersonDocumentItem = Awaited<ReturnType<typeof getPersonDocuments>>[number];
export type TenantCriterion = Awaited<ReturnType<typeof getTenantActiveCriteria>>[number];
export type TenantCriterionAdmin = Awaited<ReturnType<typeof getTenantAllCriteria>>[number];
