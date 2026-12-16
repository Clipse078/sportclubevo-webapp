import { isStaleBudgetSaveResult } from "./budget-draft-editing";

type Result = { ok: true } | { ok: false; error: string };

// One instance per mounted budget version. Account edits can run in parallel,
// but an older write must never arrive after a newer write to the same row.
export class BudgetLineQueue {
  private generations = new Map<string, number>();
  private dirty = new Set<string>();
  private tails = new Map<string, Promise<void>>();

  get dirtyCount() { return this.dirty.size; }
  get pendingCount() { return this.tails.size; }

  edit(account: string) {
    this.generations.set(account, (this.generations.get(account) ?? 0) + 1);
    this.dirty.add(account);
  }

  save(account: string, write: () => Promise<Result>, failure: string, report: (result: Result) => void) {
    const generation = this.generations.get(account);
    if (!generation || !this.dirty.has(account)) return;
    const stale = () => isStaleBudgetSaveResult(account, generation, this.generations);
    const pending = (this.tails.get(account) ?? Promise.resolve()).then(async () => {
      if (stale() || !this.dirty.has(account)) return;
      let result: Result;
      try {
        result = await write();
      } catch {
        result = { ok: false, error: failure };
      }
      if (stale()) return;
      if (result.ok) this.dirty.delete(account);
      report(result);
    }).finally(() => {
      if (this.tails.get(account) === pending) this.tails.delete(account);
    });
    this.tails.set(account, pending);
    return pending;
  }

  async readyForApproval() {
    await Promise.all([...this.tails.values()]);
    return this.dirtyCount === 0 && this.pendingCount === 0;
  }
}
