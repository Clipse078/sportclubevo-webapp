// @vitest-environment node
import type { Session } from "next-auth";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { getTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";
import { createComposerSharedReads } from "../composer-shared-reads.server";
import { createComposerGovernanceReads } from "../composer-governance-reads.server";
import { loadSceActivityCreateSurfaceBundle } from "../load-activity-create-surface-bundle.server";
import { resolvePersonEffectiveActivityGovernance } from "@/lib/sce/activity-governance/persistence/resolve-person-effective-governance";
import { resolvePersonIdForUser } from "@/lib/sce/activity-governance/persistence/resolve-person-id";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, facilities: 0, durations: 0, persons: 0, policies: 0, overrides: 0 }));
// The authenticated menu builder supplies the validated session. The bundle
// must never call a second session decoder when this context is present.
vi.mock("@/auth", () => ({ auth: () => { throw new Error("unexpected repeated session read"); } }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({
  getRequestAuthSession: () => { throw new Error("unexpected repeated session read"); },
}));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("disposable database required");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenants = ["composer-A", "composer-B"];
const kinds = ["TRAINING", "MATCH", "TOURNAMENT", "CLUB_EVENT"] as const;
const held = new Set([PERMISSIONS.TRAININGS_MANAGE, PERMISSIONS.EVENTS_MANAGE]);
function session(tenantId: string, userId = tenantId + "-user", permissionKeys = [...held]): Session {
  return { expires: "2099-01-01", user: { id: userId, activeTenantId: tenantId,
    activeMembershipId: tenantId + "-membership", permissionKeys } } as Session;
}
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  for (const [index, tenantId] of tenants.entries()) {
    await db.tenant.create({ data: { id: tenantId, key: tenantId, name: tenantId } });
    await db.user.create({ data: { id: tenantId + "-user", email: tenantId + "@fixture.invalid",
      firstName: "Fixture", lastName: "User", passwordHash: "fixture-only" } });
    await db.tenantMembership.create({ data: { id: tenantId + "-membership", tenantId, userId: tenantId + "-user" } });
    await db.person.create({ data: { id: tenantId + "-person", firstName: "Fixture", lastName: "Person",
      tenantId, userId: tenantId + "-user" } });
    for (const kind of kinds) {
      const id = tenantId + "-" + kind;
      await db.sceActivityGovernanceTypeConfig.create({ data: { id, tenantId, activityType: kind,
        defaultPublicationAuthority: kind === "TOURNAMENT" ? "APPROVAL_REQUIRED" : "DIRECT_PUBLISH" } });
      await db.sceActivityGovernanceValidator.create({ data: { tenantId, typeConfigId: id, personId: tenantId + "-validator" } });
      if (kind === "TRAINING" || kind === "MATCH") {
        await db.sceActivityGovernanceCreatorPolicy.create({ data: { tenantId, typeConfigId: id,
          personId: tenantId + "-person", createEnabled: kind !== "MATCH", publicationAuthority: "APPROVAL_REQUIRED" } });
      }
    }
    await db.facility.createMany({ data: Array.from({length:24}, (_,i) => ({
      id: tenantId + "-facility-" + i, tenantId, name: "Fixture facility " + i,
      type: "PITCH" as const, status: i === 23 ? "ARCHIVED" as const : "ACTIVE" as const, sortOrder:i,
    })) });
    await db.facilityResource.createMany({ data: Array.from({length:24}, (_,i) =>
      (["FULL_PITCH","HALF_PITCH","DRESSING_ROOM","OTHER"] as const).map((type,j) => ({
        id: tenantId + "-resource-" + i + "-" + j, tenantId, facilityId: tenantId + "-facility-" + i,
        code: "resource-" + i + "-" + j, name: "Resource " + i + "/" + j, type, sortOrder:j,
        status: i === 0 && j === 3 ? "ARCHIVED" as const : "ACTIVE" as const,
      }))).flat() });
    await db.tenantMatchOperationalPolicy.create({ data: {
      tenantId, defaultMatchDurationMinutes:90, defaultTrainingDurationMinutes:60+30*index,
      defaultTournamentDurationMinutes:120+60*index,
    } });
  }
  // Schema permits a historical incorrect link. A tenant-scoped read must not expose it.
  await db.facilityResource.create({ data: {
    id:"foreign-link", tenantId:tenants[1], facilityId:tenants[0]+"-facility-0",
    code:"foreign-link", name:"Foreign synthetic resource", type:"OTHER",
  } });
  state.db = db.$extends({ query: {
    person: { findFirst({args,query}) { state.persons++; return query(args); } },
    sceActivityGovernanceTypeConfig: { findMany({args,query}) { state.policies++; return query(args); } },
    sceActivityGovernanceCreatorPolicy: { findFirst({args,query}) { state.overrides++; return query(args); } },
    facility: { findMany({args,query}) { state.facilities++; return query(args); } },
    tenantMatchOperationalPolicy: { findUnique({args,query}) { state.durations++; return query(args); } },
  } }) as unknown as PrismaClient;
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });

function direct(tenantId: string) {
  return Promise.all([
    ...Array.from({length:4}, () => getFacilitiesForTenant(tenantId)),
    ...Array.from({length:2}, () => getTenantOperationalDurationPolicy(tenantId)),
  ]);
}
function shared(tenantId: string) {
  const read = createComposerSharedReads(tenantId);
  return Promise.all([
    ...Array.from({length:4}, () => read.facilities(tenantId)),
    ...Array.from({length:2}, () => read.durations(tenantId)),
  ]);
}

it("preserves actual DB results and cuts repeated tenant master-data calls from six to two", async () => {
  const measure = async (run: typeof direct, tenantId: string, expectedFacilities: number, expectedDurations: number) => {
    const oldF = state.facilities, oldD = state.durations;
    const start = performance.now();
    const result = await run(tenantId);
    const elapsed = performance.now() - start;
    expect(state.facilities-oldF).toBe(expectedFacilities);
    expect(state.durations-oldD).toBe(expectedDurations);
    return { result, elapsed };
  };
  // Alternating order to reduce warmup bias; neither timing is a hosted measurement.
  const baseline: number[] = [], candidate: number[] = [];
  for(let i=0; i<16; i++){
    const tenantId = tenants[i%2];
    let a: Awaited<ReturnType<typeof measure>>, b: typeof a;
    if (i%4<2) {
      a=await measure(direct,tenantId,4,2); b=await measure(shared,tenantId,1,1);
    } else {
      b=await measure(shared,tenantId,1,1); a=await measure(direct,tenantId,4,2);
    }
    expect(a.result).toEqual(b.result);
    if(i>=4){ baseline.push(a.elapsed); candidate.push(b.elapsed); }
  }
  const p75 = (rows:number[]) => [...rows].sort((a,b)=>a-b)[Math.ceil(rows.length*.75)-1];
  console.info("SCE_COMPOSER_SHARED_READS", JSON.stringify({
    engine:"disposable PGlite", pairs:baseline.length, baselineP75Ms:p75(baseline), candidateP75Ms:p75(candidate),
    baselineCalls:6,candidateCalls:2,
  }));
}, 60_000);

it("filters wrong-tenant and archived resources and reads fresh policy for a subsequent bundle", async () => {
  const [a,b] = await Promise.all(tenants.map(async tenantId => {
    const read = createComposerSharedReads(tenantId);
    return { facilities:await read.facilities(tenantId), policy:await read.durations(tenantId) };
  }));
  for(const [index, snapshot] of [a,b].entries()){
    expect(snapshot.facilities).toHaveLength(23);
    expect(snapshot.facilities.flatMap(f => f.resources)).toHaveLength(91);
    expect(snapshot.facilities.every(f => f.tenantId===tenants[index] &&
      f.resources.every(r => r.tenantId===tenants[index] && r.status!=="ARCHIVED"))).toBe(true);
  }
  expect(a.policy.TRAINING.durationMinutes).toBe(60);
  expect(b.policy.TRAINING.durationMinutes).toBe(90);
  await fixture.db.tenantMatchOperationalPolicy.update({
    where:{tenantId:tenants[0]}, data:{defaultTrainingDurationMinutes:75},
  });
  expect((await createComposerSharedReads(tenants[0]).durations(tenants[0])).TRAINING.durationMinutes).toBe(75);
  expect((await createComposerSharedReads(tenants[1]).durations(tenants[1])).TRAINING.durationMinutes).toBe(90);
});

it("preserves separate per-kind governance with one person and policy lookup per menu actor", async () => {
  const snapshot = () => [state.persons, state.policies, state.overrides];
  const measure = async (tenantId: string, shared: boolean) => {
    const before = snapshot();
    const start = performance.now();
    const userId = tenantId + "-user";
    const load = createComposerGovernanceReads(tenantId, userId, session(tenantId));
    const rows = await Promise.all(kinds.map(async activityType => shared ? load(activityType) :
      resolvePersonEffectiveActivityGovernance({ tenantId, personId: (await resolvePersonIdForUser(tenantId, userId))!,
        activityType, heldPermissions: held })));
    expect(snapshot().map((value, index) => value - before[index])).toEqual(shared ? [1, 1, 4] : [4, 4, 4]);
    return { rows, ms: performance.now() - start };
  };
  const baseline: number[] = [], candidate: number[] = [];
  for (let i = 0; i < 16; i++) {
    const tenantId = tenants[i % 2];
    const first = i % 4 < 2;
    const a = first ? await measure(tenantId, false) : await measure(tenantId, true);
    const b = first ? await measure(tenantId, true) : await measure(tenantId, false);
    expect(a.rows).toEqual(b.rows);
    expect(a.rows.map(row => [row.activityType, row.mayCreate, row.publicationAuthority])).toEqual([
      ["TRAINING", true, "APPROVAL_REQUIRED"],
      ["MATCH", false, "APPROVAL_REQUIRED"],
      ["TOURNAMENT", true, "APPROVAL_REQUIRED"],
      ["CLUB_EVENT", true, "DIRECT_PUBLISH"],
    ]);
    expect(a.rows.every(row => row.personId === tenantId + "-person" &&
      row.validatorPersonIds.length === 1 && row.validatorPersonIds[0] === tenantId + "-validator")).toBe(true);
    if (i >= 4) { baseline.push((first ? a : b).ms); candidate.push((first ? b : a).ms); }
  }
  const p75 = (values: number[]) => [...values].sort((a,b) => a-b)[Math.ceil(values.length * .75)-1];
  console.info("SCE_COMPOSER_GOVERNANCE_SHARED_READS", JSON.stringify({ engine: "disposable PGlite",
    pairs: baseline.length, baselineCalls: 12, candidateCalls: 6, baselineP75Ms: p75(baseline), candidateP75Ms: p75(candidate) }));
}, 60_000);

it("binds the snapshot to the exact actor and keeps creator revocation and fresh bundles independent", async () => {
  const a = tenants[0], b = tenants[1];
  expect(() => createComposerGovernanceReads(a, a+"-user", session(b))).toThrow("actor mismatch");
  expect(() => createComposerGovernanceReads(a, b+"-user", session(a))).toThrow("actor mismatch");
  const before = state.persons;
  const read = createComposerSharedReads(a, { userId: a+"-user", session: session(a) });
  expect(() => read.governance(b, "MATCH")).toThrow("tenant mismatch");
  expect(state.persons).toBe(before);
  const [first, other] = await Promise.all([
    read.governance(a, "TRAINING"),
    createComposerGovernanceReads(b, b+"-user", session(b))("TRAINING"),
  ]);
  expect(first?.personId).toBe(a+"-person");
  expect(other.personId).toBe(b+"-person");
  await fixture.db.sceActivityGovernanceCreatorPolicy.updateMany({
    where: { tenantId: a, typeConfigId: a+"-TRAINING" }, data: { createEnabled: false },
  });
  // The shared policy read is not a replacement for the live creator check.
  expect((await read.governance(a, "TRAINING"))?.mayCreate).toBe(false);
  expect((await createComposerGovernanceReads(a, a+"-user", session(a))("TRAINING")).mayCreate).toBe(false);
  expect((await createComposerGovernanceReads(b, b+"-user", session(b))("TRAINING")).mayCreate).toBe(true);
  const eventsOnly = createComposerGovernanceReads(b, b+"-user", session(b, b+"-user", [PERMISSIONS.EVENTS_MANAGE]));
  expect((await eventsOnly("TRAINING")).mayCreate).toBe(false);
  await fixture.db.person.update({ where: { id: a+"-person" }, data: { userId: null } });
  const unlinked = createComposerGovernanceReads(a, a+"-user", session(a));
  const policies = state.policies, overrides = state.overrides;
  expect(await unlinked("MATCH")).toMatchObject({ personId: "unlinked", mayCreate: true, validatorPersonIds: [] });
  expect([state.policies, state.overrides]).toEqual([policies, overrides]);
});

it("uses the validated menu actor in the real composer bundle and does not read denied types", async () => {
  const tenantId = tenants[1], userId = tenantId + "-user";
  const input = { tenantId, userId, tenantClubName: "Fixture", tenantLogoUrl: null,
    timeZone: "Europe/Zurich", validatedSession: session(tenantId) };
  const none = { training: false, match: false, tournament: false, veranstaltung: false };
  const counts = () => [state.persons, state.policies, state.overrides, state.facilities, state.durations];
  const before = counts();
  expect(await loadSceActivityCreateSurfaceBundle({ ...input, permissions: none })).toEqual({
    trainingComposer: null, matchComposer: null, tournamentComposer: null, clubEventComposer: null,
  });
  expect(counts()).toEqual(before);
  const result = await loadSceActivityCreateSurfaceBundle({ ...input, permissions: { ...none, veranstaltung: true } });
  expect(result.clubEventComposer?.effectiveGovernance).toMatchObject({
    personId: tenantId + "-person", activityType: "CLUB_EVENT", mayCreate: true,
    validatorPersonIds: [tenantId + "-validator"],
  });
  expect([result.trainingComposer, result.matchComposer, result.tournamentComposer]).toEqual([null, null, null]);
  expect(counts().map((value, index) => value - before[index])).toEqual([1, 1, 1, 1, 0]);
});
