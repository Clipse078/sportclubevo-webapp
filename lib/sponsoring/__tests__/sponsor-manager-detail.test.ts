import { describe, expect, it, vi } from "vitest";
import { loadSponsorManagerDetail } from "../sponsor-manager-detail";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe("sponsor manager detail read scheduling", () => {
  it("performs no manager-only reads for a read-only user", async () => {
    const resolveCanCampaign = vi.fn(async () => true);
    const readDeals = vi.fn(async () => ["deal"]);
    const eventChoices = vi.fn(async () => ["event"]);
    expect(await loadSponsorManagerDetail({
      canManage: false, resolveCanCampaign, readDeals, eventChoices,
    })).toEqual({ canCampaign: false, deals: null, events: [] });
    expect(resolveCanCampaign).not.toHaveBeenCalled();
    expect(readDeals).not.toHaveBeenCalled();
    expect(eventChoices).not.toHaveBeenCalled();
  });

  it("starts independent reads together and waits for deals before events", async () => {
    const campaign = deferred<boolean>();
    const deals = deferred<string[] | null>();
    const events = deferred<string[]>();
    const resolveCanCampaign = vi.fn(() => campaign.promise);
    const readDeals = vi.fn(() => deals.promise);
    const eventChoices = vi.fn(() => events.promise);
    const result = loadSponsorManagerDetail({
      canManage: true, resolveCanCampaign, readDeals, eventChoices,
    });
    expect(resolveCanCampaign).toHaveBeenCalledOnce();
    expect(readDeals).toHaveBeenCalledOnce();
    expect(eventChoices).not.toHaveBeenCalled();
    deals.resolve([]);
    await Promise.resolve();
    expect(eventChoices).toHaveBeenCalledOnce();
    events.resolve(["event"]);
    campaign.resolve(false);
    expect(await result).toEqual({ canCampaign: false, deals: [], events: ["event"] });
  });

  it("skips event choices when the engagement schema is unavailable", async () => {
    const eventChoices = vi.fn(async () => ["event"]);
    expect(await loadSponsorManagerDetail({
      canManage: true,
      resolveCanCampaign: async () => true,
      readDeals: async () => null,
      eventChoices,
    })).toEqual({ canCampaign: true, deals: null, events: [] });
    expect(eventChoices).not.toHaveBeenCalled();
  });

  it("propagates failures rather than manufacturing successful authorization", async () => {
    const error = new Error("authorization read failed");
    await expect(loadSponsorManagerDetail({
      canManage: true,
      resolveCanCampaign: async () => { throw error; },
      readDeals: async () => null,
      eventChoices: async () => [],
    })).rejects.toBe(error);
  });
});
