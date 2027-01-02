import { beforeEach, describe, expect, it, vi } from "vitest";

const { read } = vi.hoisted(() => ({read: vi.fn<(tenantId: string) => Promise<unknown>>() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/facilities/queries", () => ({getFacilitiesForTenant: read}));

type ComposerFixtureInput = {
  tenantId: string;
  facilityRead: (tenantId: string) => Promise<unknown>;
};
vi.mock("@/lib/training/composer/load-training-composer-create-surface-props.server", () => ({
  loadTrainingComposerCreateSurfaceProps: async ({tenantId, facilityRead}: ComposerFixtureInput) => ({facilities: await facilityRead(tenantId)}),
}));
vi.mock("@/lib/matchcenter/composer/load-match-composer-create-surface-props.server", () => ({
  loadMatchComposerCreateSurfaceProps: async ({tenantId, facilityRead}: ComposerFixtureInput) => ({facilities: await facilityRead(tenantId)}),
}));
vi.mock("@/lib/tournaments/composer/load-tournament-composer-create-surface-props.server", () => ({
  loadTournamentComposerCreateSurfaceProps: async ({tenantId, facilityRead}: ComposerFixtureInput) => ({facilities: await facilityRead(tenantId)}),
}));
vi.mock("@/lib/club-events/composer/load-club-event-composer-create-surface-props.server", () => ({
  loadClubEventComposerCreateSurfaceProps: async ({tenantId, facilityRead}: ComposerFixtureInput) => ({facilities: await facilityRead(tenantId)}),
}));

import { createComposerFacilityRead } from "../composer-facility-read.server";
import { loadSceActivityCreateSurfaceBundle } from "../load-activity-create-surface-bundle.server";

beforeEach(() => {
  read.mockReset();
  read.mockImplementation(async tenantId => [{id: tenantId}]);
});

describe("request-local composer facility read", () => {
  it("does not query until an authorized composer requests facilities and coalesces concurrent reads", async () => {
    const scoped = createComposerFacilityRead("club-a");
    expect(read).not.toHaveBeenCalled();
    const reads = Array.from({length: 4}, () => scoped("club-a"));
    expect(reads.every(pending => pending === reads[0])).toBe(true);
    expect(await Promise.all(reads)).toEqual(Array.from({length:4}, () => [{id:"club-a"}]));
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith("club-a");
  });
  it("rejects a mismatched tenant before any query", async () => {
    const scoped = createComposerFacilityRead("club-a");
    expect(() => scoped("club-b")).toThrow("COMPOSER_FACILITY_TENANT_MISMATCH");
    expect(read).not.toHaveBeenCalled();
    await scoped("club-a");
    expect(read).toHaveBeenCalledWith("club-a");
  });
  it("never reuses a previous bundle or another tenant", async () => {
    const first = createComposerFacilityRead("club-a");
    const second = createComposerFacilityRead("club-a");
    const other = createComposerFacilityRead("club-b");
    const firstPending = first("club-a");
    const secondPending = second("club-a");
    expect(firstPending).not.toBe(secondPending);
    expect(await other("club-b")).toEqual([{id:"club-b"}]);
    await Promise.all([firstPending,secondPending]);
    expect(read.mock.calls).toEqual([["club-a"],["club-a"],["club-b"]]);
  });
});

describe("composer bundle uses its scoped query without widening permissions", () => {
  const fixture = {tenantId:"club-a",userId:"user-a",timeZone:"Europe/Zurich",tenantClubName:"Club A",tenantLogoUrl:null};
  it("all four permitted composers share one database read", async () => {
    const result = await loadSceActivityCreateSurfaceBundle({...fixture,permissions:{training:true,match:true,tournament:true,veranstaltung:true}});
    expect(Object.values(result)).toEqual(Array.from({length:4},()=>({facilities:[{id:"club-a"}]})));
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith("club-a");
  });
  it("denied composers are never loaded and an empty permission set performs no facility query", async () => {
    const permissions={training:false,match:false,tournament:false,veranstaltung:false};
    const empty = await loadSceActivityCreateSurfaceBundle({...fixture,permissions});
    expect(Object.values(empty)).toEqual([null,null,null,null]);
    expect(read).not.toHaveBeenCalled();
    const trainingOnly=await loadSceActivityCreateSurfaceBundle({...fixture,permissions:{...permissions,training:true}});
    expect(trainingOnly.trainingComposer).toEqual({facilities:[{id:"club-a"}]});
    expect(trainingOnly.matchComposer).toBeNull();
    expect(trainingOnly.tournamentComposer).toBeNull();
    expect(trainingOnly.clubEventComposer).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });
});
