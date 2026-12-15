import { afterEach, expect, it, vi } from "vitest";
import { sharedClubRead } from "../shared-club-read";
import { ReadCapacityExceeded, createReadGate } from "../preview-capacity";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("shares only pending same-club reads and isolates mutable results", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SCE_CAPACITY_TRIAL", "1");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "test");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "test");
  const load = vi.fn(async (club: string) => new Set([club]));
  const read = sharedClubRead(load);
  const [a,b,c] = await Promise.all([read("one"),read("one"),read("two")]);
  a.clear();
  expect([...b]).toEqual(["one"]);
  expect([...c]).toEqual(["two"]);
  expect(load).toHaveBeenCalledTimes(2);
  await read("one");
  expect(load).toHaveBeenCalledTimes(3);
  vi.stubEnv("VERCEL_ENV","production");
  await Promise.all([read("one"), read("one")]);
  expect(load).toHaveBeenCalledTimes(5);
});

it("returns explicit backpressure without swallowing unrelated failures", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const gate = createReadGate(1,0,100);
  const result = await gate(async () => { throw new ReadCapacityExceeded(); });
  expect(result.status).toBe(503);
  expect(result.headers.get("retry-after")).toBe("2");
  await expect(gate(async () => { throw new Error("unknown"); })).rejects.toThrow("unknown");
});
