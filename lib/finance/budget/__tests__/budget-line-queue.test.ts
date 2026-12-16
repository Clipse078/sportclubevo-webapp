import { expect, it, vi } from "vitest";
import { BudgetLineQueue } from "../budget-line-queue";

it("keeps an unblurred edit dirty when the previous write resolves", async () => {
  const queue = new BudgetLineQueue();
  const report = vi.fn();
  queue.edit("a");
  const pending = queue.save("a", async () => ({ok:true}), "failed", report);
  await Promise.resolve();
  queue.edit("a");
  await pending;
  expect(report).not.toHaveBeenCalled();
  expect(await queue.readyForApproval()).toBe(false);
});

it("orders same-account saves, skips superseded writes and saves unrelated accounts independently", async () => {
  const queue = new BudgetLineQueue();
  const writes: number[] = [];
  let finish!: () => void;
  const gate = new Promise<void>(resolve => {finish=resolve;});
  const save = (account:string, value:number) => {
    queue.edit(account);
    return queue.save(account, async () => {
      if (value === 1) await gate;
      writes.push(value);
      return {ok:true};
    }, "failed", vi.fn());
  };
  void save("a",1);
  await Promise.resolve();
  void save("a",2);
  void save("a",3);
  await save("b",4);
  expect(writes).toEqual([4]);
  expect(queue.pendingCount).toBe(1);
  finish();
  expect(await queue.readyForApproval()).toBe(true);
  expect(writes).toEqual([4,1,3]);
});

it("avoids writes for untouched rows and requires explicit recovery after a rejected save", async () => {
  const queue = new BudgetLineQueue();
  const report = vi.fn();
  const write = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValue({ok:true});
  expect(queue.save("a",write,"offline",report)).toBeUndefined();
  queue.edit("a");
  await queue.save("a",write,"offline",report);
  expect(report).toHaveBeenCalledWith({ok:false,error:"offline"});
  expect(await queue.readyForApproval()).toBe(false);
  expect(write).toHaveBeenCalledTimes(1);
  await queue.save("a",write,"offline",report);
  expect(await queue.readyForApproval()).toBe(true);
});
