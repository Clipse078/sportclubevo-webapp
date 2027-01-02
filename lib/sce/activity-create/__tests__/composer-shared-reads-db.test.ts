// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { getFacilitiesForTenant } from "@/lib/facilities/queries";
import { getTenantOperationalDurationPolicy } from "@/lib/operational/tenant-operational-duration-policy-service";
import { createComposerSharedReads } from "../composer-shared-reads.server";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, facilities: 0, durations: 0 }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("disposable database required");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenants = ["composer-A", "composer-B"];
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  for (const [index, tenantId] of tenants.entries()) {
    await db.tenant.create({ data: { id: tenantId, key: tenantId, name: tenantId } });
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
