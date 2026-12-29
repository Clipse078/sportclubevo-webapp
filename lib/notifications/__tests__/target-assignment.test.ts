import { describe, expect, it, vi } from "vitest";
import { resolveTargetAssignment } from "../target-assignment";

const change = { tenantId: "club", targetId: "goal", actorUserId: "sender",
  previousPersonId: "old", personId: "person", eventId: "audit1" };

function fixture(userId: string | null = "receiver", allow = true) {
  const findFirst = vi.fn().mockResolvedValue(userId ? { responsiblePerson: { userId } } : null);
  const check = vi.fn().mockResolvedValue(allow);
  return { findFirst, check, resolve: (patch: Partial<Parameters<typeof resolveTargetAssignment>[1]> = {}) =>
    resolveTargetAssignment({ target: { findFirst } } as unknown as Parameters<typeof resolveTargetAssignment>[0],
      { ...change, ...patch }, check) };
}

describe("Ziel assignment notification", () => {
  it("checks the stored owner, club and active account before recipient access", async () => {
    const { resolve, findFirst, check } = fixture();
    const item = await resolve();
    expect(findFirst).toHaveBeenCalledWith({
      where: { tenantId: "club", id: "goal", responsiblePersonId: "person",
        responsiblePerson: { is: { tenantId: "club", id: "person", isActive: true,
          user: { is: { isActive: true, tenantMemberships: { some: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } } } } } } } },
      select: { responsiblePerson: { select: { userId: true } } },
    });
    expect(check).toHaveBeenCalledWith({ tenantId: "club", targetId: "goal", userId: "receiver" });
    expect(item).toMatchObject({ recipientUserId: "receiver", href: "/vereinsleitung/targets/goal" });
  });
  it.each([{ personId: null }, { previousPersonId: "person" }, { eventId: "" }, { tenantId: " " },
    { actorUserId: "" }, { targetId: "" }])("skips invalid or unchanged assignments %j", async patch => {
    const f = fixture();
    expect(await f.resolve(patch)).toBeNull();
    expect(f.findFirst).not.toHaveBeenCalled();
  });
  it.each([null, "sender"])("suppresses absent and self recipients %s", async id => {
    const f = fixture(id);
    expect(await f.resolve()).toBeNull();
    expect(f.check).not.toHaveBeenCalled();
  });
  it("suppresses inaccessible goals", async () => {
    expect(await fixture("receiver", false).resolve()).toBeNull();
  });
  it("distinguishes a new reassignment from a retry", async () => {
    const f = fixture();
    const first = await f.resolve();
    expect(first).toEqual(await f.resolve());
    expect(first?.deduplicationKey).not.toBe((await f.resolve({ eventId: "audit2" }))?.deduplicationKey);
  });
});
