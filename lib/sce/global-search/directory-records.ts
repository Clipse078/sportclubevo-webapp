import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { buildPersonNameSearchOrClauses } from "@/lib/people/person-name-search";
import { resolveLongTeamName } from "@/lib/teams/team-naming";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { loadOrgUnitIds } from "@/lib/org/queries";
import { buildActorContext } from "@/lib/visibility/actor-context";
import { canAccessOrgUnit, canListOrgUnits } from "@/lib/visibility/org-unit-access";
import { foldSearch, matchesSearchTerms } from "./query";
import type { RecordResult } from "./records";

const CANDIDATES = 16;
const LIMIT = 8;
const literal = (value: string) => value.replace(/[\\%_]/g, "\\$&");

/** Bounded spelling alternatives without adding a DB extension or reading every
 * person. Keep original text first and handle common Swiss umlaut spellings. */
export function directoryNameVariants(text: string): string[] {
  const candidates = [
    text,
    text.normalize("NFD").replace(/\p{M}/gu, ""),
    text.replace(/ä/gi, "ae").replace(/ö/gi, "oe").replace(/ü/gi, "ue"),
    text.replace(/ae/gi, "ä").replace(/oe/gi, "ö").replace(/ue/gi, "ü"),
    text.replace(/a/gi, "ä"), text.replace(/o/gi, "ö"), text.replace(/u/gi, "ü"),
  ];
  return [...new Map(candidates.map(value => [value.toLocaleLowerCase("de-CH"), value])).values()].slice(0, 7);
}
const contains = (text: string) => ({ contains: literal(text), mode: "insensitive" as const });
const equals = (text: string) => ({ equals: text, mode: "insensitive" as const });
const personSelect = { id: true, firstName: true, lastName: true, displayName: true } as const;

async function people(tenantId: string, text: string, scoped: boolean): Promise<RecordResult[]> {
  // People directory and canonical detail both require PEOPLE_VIEW. Search
  // deliberately selects fewer fields: no email, phone, photo, child/guardian,
  // medical, financial or membership details. Only active people.
  const clauses = directoryNameVariants(text).flatMap(variant =>
    buildPersonNameSearchOrClauses(literal(variant)).filter(clause => !("email" in clause)));
  const where = { tenantId, isActive: true };
  const orderBy = [{ lastName: "asc" as const }, { firstName: "asc" as const }, { id: "asc" as const }];
  const terms = text.split(/\s+/);
  const exact: Prisma.PersonWhereInput[] = [
    { displayName: equals(text) }, { firstName: equals(text) }, { lastName: equals(text) },
    ...(terms.length >= 2 ? [
      { firstName: equals(terms[0]), lastName: equals(terms.slice(1).join(" ")) },
      { lastName: equals(terms[0]), firstName: equals(terms.slice(1).join(" ")) },
    ] : []),
  ];
  const [broad, exactRows] = await Promise.all([
    prisma.person.findMany({ where: { ...where, OR: clauses }, select: personSelect, orderBy, take: CANDIDATES }),
    scoped ? prisma.person.findMany({ where: { ...where, OR: exact }, select: personSelect, orderBy, take: LIMIT }) : [],
  ]);
  return [...new Map([...exactRows, ...broad].map(row => [row.id, row])).values()]
    .map(row => ({
      kind: "people" as const,
      title: row.displayName?.trim() || [row.firstName, row.lastName].join(" ").trim(),
      href: "/dashboard/persons/" + encodeURIComponent(row.id), reference: null, status: null,
    })).filter(row => row.title.length > 0);
}

const currentSeason = { ...currentTeamSeasonWhere(), status: "ACTIVE" as const };
const teamSelect = {
  id: true, name: true, shortName: true, alternativeName: true,
  teamSeasons: {
    where: currentSeason,
    take: 1, orderBy: [{ createdAt: "desc" as const }, { id: "asc" as const }],
    select: { displayName: true, shortName: true },
  },
} satisfies Prisma.TeamSelect;

async function teams(tenantId: string, text: string, scoped: boolean): Promise<RecordResult[]> {
  // Teams overview and the cockpit require the same tenant-wide team
  // permission. Historical season names are not substituted for current ones.
  const where = { tenantId, isActive: true };
  const conditions: Prisma.TeamWhereInput[] = text.split(/\s+/).filter(Boolean).map(word => ({
    OR: [
      { name: contains(word) }, { shortName: contains(word) }, { alternativeName: contains(word) },
      { teamSeasons: { some: { ...currentSeason, OR: [{ displayName: contains(word) }, { shortName: contains(word) }] } } },
    ],
  }));
  const orderBy = [{ name: "asc" as const }, { id: "asc" as const }];
  const [broad, exact] = await Promise.all([
    prisma.team.findMany({ where: { ...where, AND: conditions }, select: teamSelect, orderBy, take: CANDIDATES }),
    scoped || /\d/.test(text) ? prisma.team.findMany({
      where: { ...where, OR: [
        { name: equals(text) }, { shortName: equals(text) }, { alternativeName: equals(text) },
        { teamSeasons: { some: { ...currentSeason, OR: [{ displayName: equals(text) }, { shortName: equals(text) }] } } },
      ] }, select: teamSelect, orderBy, take: LIMIT,
    }) : [],
  ]);
  return [...new Map([...exact, ...broad].map(row => [row.id, row])).values()].flatMap(row => {
    const active = row.teamSeasons[0];
    const canonical = resolveLongTeamName({
      teamName: row.name, teamShortName: row.shortName, teamAlternativeName: row.alternativeName,
      teamSeasonDisplayName: active?.displayName,
    });
    if (!canonical) return [];
    const names = [canonical, row.shortName, row.alternativeName, active?.displayName, active?.shortName]
      .filter((name): name is string => !!name?.trim());
    // Do not confuse F2 with F20/F12 or an archived seasonal alias. Include
    // a useful matched alias next to the canonical title only where necessary.
    if (text.split(/\s+/).filter(word => /\d/.test(word)).some(word => !names.some(name => matchesSearchTerms(name, word)))) return [];
    const matched = names.find(name => matchesSearchTerms(name, text)) ??
      names.find(name => text.split(/\s+/).some(word => /\d/.test(word) && !matchesSearchTerms(canonical, word) && matchesSearchTerms(name, word)));
    const alias = matched && !foldSearch(canonical).includes(foldSearch(matched)) ? matched : null;
    const title = alias ? canonical + " · " + alias : canonical;
    return [{ kind: "teams" as const, title, href: "/dashboard/teams/" + encodeURIComponent(row.id), status: null, reference: null }];
  });
}

/** The detail route admits global readers or members of the exact active unit.
 * Narrow readers must use the explicit Organisation scope; no general browsing
 * or transitive membership. Match authorised active rooted rows before the cap. */
async function orgUnits(access: ApiTenantPermissionContext, text: string, scoped: boolean): Promise<RecordResult[]> {
  const { tenantId, actorUserId, roleKeys, permissionKeys } = access;
  const actor = buildActorContext({ id: actorUserId, roleKeys, permissionKeys }, [], [], tenantId);
  const global = canListOrgUnits(actor);
  if (!global && !scoped) return [];
  const memberIds = global ? undefined : await loadOrgUnitIds(actorUserId, tenantId);
  if (memberIds && !memberIds.length) return [];
  const where: Prisma.OrgUnitWhereInput = {
    ...activeRootedOrgUnitWhere(tenantId),
    ...(memberIds ? { id: { in: memberIds } } : {}),
  };
  const select = { id: true, name: true } as const;
  const orderBy = [{ name: "asc" as const }, { id: "asc" as const }];
  const variants = directoryNameVariants(text);
  const [exact, broad] = await Promise.all([
    prisma.orgUnit.findMany({ where: { AND: [where, { OR: variants.map(name => ({ name: equals(name) })) }] },
      select, orderBy, take: LIMIT }),
    prisma.orgUnit.findMany({ where: { AND: [where, ...text.split(/\s+/).map(word => ({
      OR: directoryNameVariants(word).map(name => ({ name: contains(name) })),
    }))] }, select, orderBy, take: CANDIDATES }),
  ]);
  // Recheck the live narrow scope after fetching names, not the earlier membership snapshot alone.
  const currentActor = memberIds ? { ...actor, orgUnitIds: await loadOrgUnitIds(actorUserId, tenantId) } : actor;
  return [...new Map([...exact, ...broad].map(row => [row.id, row])).values()]
    .filter(row => canAccessOrgUnit(row.id, currentActor))
    .map(row => ({ kind: "orgUnits", title: row.name, href: "/dashboard/org-units/" + encodeURIComponent(row.id),
      reference: null, status: null }));
}

export async function searchDirectoryRecords(access: ApiTenantPermissionContext, text: string, requested: { people: boolean; teams: boolean; orgUnits: boolean }): Promise<RecordResult[]> {
  const { tenantId, permissionKeys } = access;
  if (!tenantId || text.trim().length < 2) return [];
  const scopes = Number(requested.people) + Number(requested.teams) + Number(requested.orgUnits);
  const [persons, clubTeams, units] = await Promise.all([
    requested.people && permissionKeys.includes(P.PEOPLE_VIEW) ? people(tenantId, text, scopes === 1) : [],
    requested.teams && permissionKeys.some(key => key === P.TEAMS_VIEW || key === P.TEAMS_MANAGE) ? teams(tenantId, text, scopes === 1) : [],
    requested.orgUnits ? orgUnits(access, text, scopes === 1) : [],
  ]);
  return [...persons, ...clubTeams, ...units];
}
