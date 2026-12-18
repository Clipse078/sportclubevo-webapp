import type { Pool } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { startupTimingPreview, isolatedPreview, capacityPreview, createReadGate, monitorPool } from "../preview-capacity";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("isolates passive shell timings without enabling pool warmup or batching", () => {
  vi.stubEnv("SCE_STREAM_SHELL_TRIAL", "1");
  vi.stubEnv("SCE_CAPACITY_TRIAL", "0");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "fixture");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "fixture");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(startupTimingPreview()).toBe(false);
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(startupTimingPreview()).toBe(true);
  expect(capacityPreview()).toBe(false);
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "other");
  expect(startupTimingPreview()).toBe(false);
});

function quiet() {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
}

it("requires a pinned isolated preview even if the flag is set", () => {
  vi.stubEnv("SCE_CAPACITY_TRIAL", "1");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "fixture");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "fixture");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(capacityPreview()).toBe(false);
  vi.stubEnv("VERCEL_ENV", "preview");
  expect(capacityPreview()).toBe(true);
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "other");
  expect(capacityPreview()).toBe(false);
});

it("can isolate shell delivery from database experiments without relaxing the data boundary", () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "fixture");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "fixture");
  vi.stubEnv("SCE_CAPACITY_TRIAL", "0");
  expect(isolatedPreview()).toBe(true);
  expect(capacityPreview()).toBe(false);
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "other");
  expect(isolatedPreview()).toBe(false);
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "fixture");
  vi.stubEnv("VERCEL_ENV", "production");
  expect(isolatedPreview()).toBe(false);
});

it("bounds a synchronized 100-call burst and recovers without running rejected work", async () => {
  quiet();
  const read = createReadGate(12, 24, 400);
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  let current = 0, high = 0;
  const calls: number[] = [];
  const work = Array.from({ length: 100 }, (_, i) => read(async () => {
    high = Math.max(high, ++current);
    calls.push(i);
    await blocked;
    current--;
    return new Response("ok");
  }));
  await Promise.resolve();
  expect(current).toBe(12);
  release();
  const replies = await Promise.all(work);
  expect(high).toBe(12);
  expect(calls).toEqual(Array.from({ length: 36 }, (_, i) => i));
  expect(replies.filter(r => r.status === 503 && r.headers.get("Retry-After") === "2")).toHaveLength(64);
  expect((await read(async () => new Response("ok"))).status).toBe(200);
});

it("expires waiters, returns slots on exceptions and preserves permission denials", async () => {
  quiet();
  vi.useFakeTimers();
  const read = createReadGate(1, 1, 400);
  let release!: () => void;
  const active = read(() => new Promise(resolve => { release = () => resolve(new Response()); }));
  const abandoned = vi.fn();
  const queued = read(abandoned);
  await vi.advanceTimersByTimeAsync(401);
  expect((await queued).status).toBe(503);
  release();
  await active;
  expect(abandoned).not.toHaveBeenCalled();
  await expect(read(async () => { throw new Error("unexpected"); })).rejects.toThrow("unexpected");
  expect((await read(async () => new Response(null, { status: 403 }))).status).toBe(403);
});

it("protects both pool checkout forms and isolates saturation per request", async () => {
  quiet();
  const acquire = vi.fn();
  const pool = { connect: acquire, waitingCount: 48, on: vi.fn() } as unknown as Pool;
  monitorPool(pool);
  const read = createReadGate(2, 1, 400);
  const replies = await Promise.all([
    read(async () => {
      await pool.connect();
      return new Response();
    }),
    read(async () => new Response(null, { status: 401 })),
  ]);
  expect(replies.map(r => r.status)).toEqual([503, 401]);
  const cb = vi.fn();
  pool.connect(cb);
  await Promise.resolve();
  expect(cb).toHaveBeenCalledWith(expect.any(Error), undefined, expect.any(Function));
  expect(acquire).not.toHaveBeenCalled();
});
