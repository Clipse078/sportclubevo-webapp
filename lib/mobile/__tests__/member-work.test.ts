import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: async () => ({ tenant: ["tasks.view"], denied: new Set<string>() }),
}));
import { readMemberWork } from "../member-work";

const user = { id: "user", activeTenantId: "tenant", activeMembershipId: "member" };
const task = { id: "task", title: "Own title", dueAt: null, updatedAt: new Date("2026-12-31T00:00:00Z") };
function fixture(members: boolean[], rows: (typeof task)[][]) {
  let read = 0;
  const tx = {
    tenantMembership: { findFirst: vi.fn(async () => members[read] ? { id: "member", tenant: { key: "tenant", timezone: "UTC" } } : null) },
    playerSquadMember: { findMany: vi.fn(async () => []) },
    task: { findMany: vi.fn(async () => rows[read]) },
  };
  const transaction = vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
    const result = await callback(tx);
    read++;
    return result;
  });
  return { db: { $transaction: transaction } as unknown as PrismaClient, transaction, tx };
}
describe("native own-account snapshot", () => {
  it("checks two fresh snapshots and selects only minimal standalone assigned task data", async () => {
    const f = fixture([true,true], [[task],[task]]);
    const result = await readMemberWork(f.db, user);
    expect(result.status).toBe(200);
    expect(f.transaction).toHaveBeenCalledTimes(2);
    expect(f.tx.task.findMany).toHaveBeenCalledWith(expect.objectContaining({where: expect.objectContaining({
      tenantId: "tenant", visibilityScope: "ASSIGNEES_ONLY", orgUnitId: null, contextType: null, parentTaskId: null,
      assignees: {some: {tenantId: "tenant", userId: "user"}}
    })}));
    if (result.status === 200) expect(result.body.items).toEqual([expect.objectContaining({id:"task:task",title:"Own title",actions:[]})]);
  });
  it("does not disclose a stale task after live assignment revocation", async () => {
    const f = fixture([true,true], [[task],[]]);
    expect(await readMemberWork(f.db,user)).toEqual({status:409});
  });
  it("does not disclose data after the exact membership disappears", async () => {
    const f = fixture([true,false], [[task],[]]);
    expect(await readMemberWork(f.db,user)).toEqual({status:403});
  });
  it("does not query for impersonated or missing exact membership", async () => {
    const f = fixture([],[]);
    expect(await readMemberWork(f.db,{...user,isImpersonating:true})).toEqual({status:403});
    expect(await readMemberWork(f.db,{...user,activeMembershipId:null})).toEqual({status:403});
    expect(f.transaction).not.toHaveBeenCalled();
  });
});
