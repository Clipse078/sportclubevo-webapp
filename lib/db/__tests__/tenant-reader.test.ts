import { describe, expect, it, vi } from "vitest";
import { tenantReader } from "../tenant-reader";

describe("tenant read scheduling", () => {
  it("deduplicates within a tenant and discards results immediately", async () => {
    const load = vi.fn(async (club: string, ids: string[]) =>
      new Map(ids.map(id => [id, club + id])));
    const read = tenantReader(load);
    expect(await Promise.all([read("a","1"), read("a","1"), read("b","1")]))
      .toEqual(["a1","a1","b1"]);
    expect(load).toHaveBeenCalledWith("a", ["1"]);
    await read("a","1");
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("reserves turns for a quiet tenant and caps the noisy queue", async () => {
    const order: string[] = [];
    const read = tenantReader(async (club, ids) => {
      order.push(club);
      await new Promise(resolve => setTimeout(resolve, 10));
      return new Map([[ids[0], club]]);
    }, { slots: 1, size: 1, limit: 2 });
    expect(await Promise.all([read("a","1"),read("a","2"),read("a","3"),read("b","1")]))
      .toEqual(["a","a",null,"b"]);
    expect(order).toEqual(["a","b","a"]);
  });

  it("expires queued work while the active slot stays occupied", async () => {
    let release!: () => void;
    const blocker = new Promise<void>(resolve => { release = resolve; });
    const load = vi.fn(async () => { await blocker; return new Map([["1",true]]); });
    const read = tenantReader(load, { slots: 1, size: 1, deadline: 80 });
    const busy = read("a","1");
    expect(await read("b","2")).toBeNull();
    release();
    expect(await busy).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("replays a transaction conflict once for the entire batch", async () => {
    const load = vi.fn(async () => new Map([["1",true]])).mockRejectedValueOnce({ code: "P2034" });
    const read = tenantReader(load);
    expect(await Promise.all([read("a","1"),read("a","2")])).toEqual([true,undefined]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it.each([["40001",2],["40P01",2],["P2024",1],["42501",1]] as const)(
    "limits attempts for %s", async (code, attempts) => {
      const load = vi.fn(async () => { throw { code }; });
      await expect(tenantReader(load)("a","1")).rejects.toEqual({ code });
      expect(load).toHaveBeenCalledTimes(attempts);
    });
});
