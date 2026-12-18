import { AsyncLocalStorage } from "node:async_hooks";
import type { Pool, PoolClient } from "pg";

export function isolatedPreview() {
  return process.env.VERCEL_ENV === "preview" &&
    process.env.SCE_DATA_ENVIRONMENT === "PREVIEW" &&
    !!process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT &&
    process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT === process.env.SCE_DATA_DATABASE_FINGERPRINT;
}

export function capacityPreview() {
  return process.env.SCE_CAPACITY_TRIAL === "1" && isolatedPreview();
}

// Observe the normal connection path without enabling the capacity experiment.
export function startupTimingPreview() {
  return (process.env.SCE_STREAM_SHELL_TRIAL === "1" || process.env.SCE_CAPACITY_TRIAL === "1") &&
    isolatedPreview();
}

export const poolLimits = { max: 8, connectionTimeoutMillis: 1200, idleTimeoutMillis: 10000 };
const maxWaiters = 48;
type Sample = { checkouts: number; maxWaitMs: number; busy: boolean; peakQueue: number };
const samples = new AsyncLocalStorage<Sample>();

// Pool.query uses the callback overload. Interactive transactions use promises.
// Let pg cancel queued checkouts itself so a timeout cannot leak a late client.
export function monitorPool(pool: Pool) {
  const acquire = pool.connect.bind(pool);
  type Callback = Parameters<Pool["connect"]>[0];
  function connect(): Promise<PoolClient>;
  function connect(callback: Callback): void;
  function connect(callback?: Callback) {
    const sample = samples.getStore();
    const pending = pool.waitingCount;
    const start = performance.now();
    if (sample) {
      sample.peakQueue = Math.max(sample.peakQueue, pending);
      sample.checkouts++;
    }
    const record = (failed: boolean) => {
      const ms = Math.ceil(performance.now() - start);
      if (sample) {
        sample.maxWaitMs = Math.max(sample.maxWaitMs, ms);
        if (failed) sample.busy = true;
      }
      if (failed || ms >= 300) {
        console.warn("[SCE-POOL]", { failed, ms, pending, connections: pool.totalCount });
      }
    };
    if (pending >= maxWaiters) {
      record(true);
      const error = new Error("Database queue full");
      if (!callback) return Promise.reject(error);
      queueMicrotask(() => callback(error, undefined, () => {}));
      return;
    }
    if (callback) {
      return acquire((err, client, release) => {
        record(!!err);
        callback(err, client, release);
      });
    }
    return acquire().then(client => {
      record(false);
      return client;
    }, error => {
      record(true);
      throw error;
    });
  }
  pool.connect = connect;
  pool.on("error", () => console.warn("[SCE-POOL]", { idleError: true }));
}

export class ReadCapacityExceeded extends Error {}

export function poolBusy() { return samples.getStore()?.busy === true; }

export function unavailable() {
  return Response.json({ error: "Hohe Auslastung. Bitte gleich erneut versuchen." }, {
    status: 503, headers: { "Retry-After": "2", "Cache-Control": "private, no-store" },
  });
}

// One FIFO per running instance. Reserve a slot on handoff before waking a waiter.
export function createReadGate(limit: number, queue: number, timeoutMs: number) {
  let active = 0;
  const waiting = new Set<() => void>();
  async function enter() {
    if (active < limit) {
      active++;
      return true;
    }
    if (waiting.size >= queue) return false;
    return new Promise<boolean>(resolve => {
      const wake = () => {
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        waiting.delete(wake);
        resolve(false);
      }, timeoutMs);
      waiting.add(wake);
    });
  }
  return async (read: () => Promise<Response>) => {
    const start = performance.now();
    if (!(await enter())) {
      if (!samples.getStore()) console.warn("[SCE-CAPACITY]", { status: 503, rejected: true, active, waiting: waiting.size });
      return unavailable();
    }
    const sample: Sample = { checkouts: 0, maxWaitMs: 0, busy: false, peakQueue: 0 };
    const admissionMs = Math.round(performance.now() - start);
    let status = 500;
    try {
      if (samples.getStore()) return await read();
      const result = await samples.run(sample, read);
      status = sample.busy ? 503 : result.status;
      return sample.busy ? unavailable() : result;
    } catch (error) {
      if (!sample.busy && !(error instanceof ReadCapacityExceeded)) throw error;
      status = 503;
      return unavailable();
    } finally {
      const next = waiting.values().next().value;
      if (next) {
        waiting.delete(next);
        next();
      } else active--;
      const ms = Math.round(performance.now() - start);
      const log = ms > 750 || status >= 500 ? console.warn : console.info;
      if (!samples.getStore()) log("[SCE-CAPACITY]", JSON.stringify({ status, ms, admissionMs, ...sample, active, waiting: waiting.size }));
    }
  };
}

export const guardMeetingReads = createReadGate(12, 24, 400);

export const guardPreviewBurst = createReadGate(128, 0, 400);
