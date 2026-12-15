import { poolBusy } from "./preview-capacity";
import { AsyncResource } from "node:async_hooks";

// Instance-local. Only pending reads share work. Never cache a permission or response.
export function tenantReader<T>(
  load: (tenant: string, ids: string[]) => Promise<Map<string, T>>,
  { slots = 4, size = 100, limit = 100, windowMs = 12, deadline = 550 } = {},
) {
  type Entry = { start: typeof dispatch; id: string; until: number; resolve: (result: T | undefined | null) => void; reject: (e: unknown) => void };
  const queues = new Map<string, Entry[]>();
  const ready = new Set<string>();
  const running = new Map<string, number>();

  function pump() {
    for (const key of ready) {
      if (running.size >= slots) return;
      ready.delete(key);
      const queue = queues.get(key)!;
      const batch = queue.splice(0, size);
      running.set(key, batch.length);
      const start = batch[0]?.start ?? dispatch;
      void start(key, batch).finally(() => {
        running.delete(key);
        if (queue.length) ready.add(key);
        else queues.delete(key);
        pump();
      });
    }
  }

  async function dispatch(key: string, batch: Entry[]) {
    const live = batch.filter(item => {
      if (performance.now() < item.until) return true;
      item.resolve(null);
      return false;
    });
    if (!live.length) return;
    const ids = [...new Set(live.map(item => item.id))];
    try {
      let results: Map<string, T>;
      try {
        results = await load(key, ids);
      } catch (error) {
        // One replay per batch for transaction conflicts only. No retries on pool pressure.
        if (poolBusy()) return live.forEach(item => item.resolve(null));
        const code = (error as { code?: string } | null)?.code;
        if (code !== "P2034" && code !== "40001" && code !== "40P01") throw error;
        await new Promise(resolve => setTimeout(resolve, 25 + Math.random() * 50));
        if (performance.now() >= live[0].until) return live.forEach(item => item.resolve(null));
        results = await load(key, ids);
      }
      for (const item of live) item.resolve(results.get(item.id));
    } catch (error) {
      for (const item of live) {
        if (poolBusy()) item.resolve(null);
        else item.reject(error);
      }
    }
  }

  // null means overloaded, undefined delegates to the caller's normal policy.
  return (key: string, id: string) => new Promise<T | undefined | null>((resolve, reject) => {
    let queue = queues.get(key);
    if (!queue) {
      queue = [];
      queues.set(key, queue);
      setTimeout(() => { ready.add(key); pump(); }, windowMs);
    }
    if (queue.length + (running.get(key) ?? 0) >= limit) return resolve(null);
    const item: Entry = { start: AsyncResource.bind(dispatch), id, resolve, reject, until: performance.now() + deadline };
    queue.push(item);
    const pending = queue;
    const timer = setTimeout(() => {
      const index = pending.indexOf(item);
      if (index >= 0) {
        pending.splice(index, 1);
        resolve(null);
      }
    }, deadline);
    item.resolve = value => { clearTimeout(timer); resolve(value); };
    item.reject = error => { clearTimeout(timer); reject(error); };
  });
}
