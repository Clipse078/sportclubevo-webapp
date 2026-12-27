import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), group: vi.fn(), delete: vi.fn(), refs: vi.fn(), template: vi.fn(),
  transaction: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => {
  const client = {
    targetGroup: { findFirst: mocks.group, deleteMany: mocks.delete },
    platformCommunication: { findFirst: mocks.refs },
    platformCommunicationTemplate: { findFirst: mocks.template },
    $transaction: mocks.transaction,
    auditLog: { create: mocks.audit },
  };
  mocks.transaction.mockImplementation(async (fn) => fn(client));
  return { prisma: client };
});
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshTenantDeletionAuthority: mocks.auth,
}));

import { deleteTargetGroupPermanently, getTargetGroupDeletionImpact } from "../target-group-delete-service";

const input = { tenantId: "tenant-abc", userId: "test-actor", targetGroupId: "fictional-group" };
const updatedAt = new Date("2026-12-27T03:00:00Z");
const pristine = {
  id: input.targetGroupId, tenantId: input.tenantId, status: "ARCHIVED", ruleJson: null, updatedAt,
  _count: { registrations: 0, waitingListEntries: 0, requirementDraftAudienceTargetGroups: 0 },
};
const confirmed = { ...input, version: updatedAt.toISOString() };

describe("explicit, exact-tenant target-group removal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue(true);
    mocks.group.mockImplementation(async (args) => args.where.id === input.targetGroupId ? pristine : null);
    mocks.refs.mockResolvedValue(null);
    mocks.template.mockResolvedValue(null);
    mocks.delete.mockResolvedValue({ count: 1 });
    mocks.audit.mockResolvedValue({});
  });

  it("checks explicit current authority before revealing existence", async () => {
    mocks.auth.mockResolvedValue(false);
    await expect(getTargetGroupDeletionImpact(input)).rejects.toMatchObject({ status: 403 });
    expect(mocks.group).not.toHaveBeenCalled();
  });

  it.each([null, { ...pristine, tenantId: null }, { ...pristine, tenantId: "foreign" }])(
    "denies absent/global/foreign rows", async (group) => {
      mocks.group.mockResolvedValue(group);
      await expect(getTargetGroupDeletionImpact(input)).rejects.toMatchObject({ status: 404 });
      expect(mocks.refs).not.toHaveBeenCalled();
    },
  );

  it("returns only a revision for an unreferenced exact-tenant group", async () => {
    expect(await getTargetGroupDeletionImpact(input)).toEqual({ version: confirmed.version });
    expect(mocks.group).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: input.targetGroupId, tenantId: input.tenantId },
    }));
    expect(mocks.auth).toHaveBeenCalledTimes(2);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("requires archiving before permanent removal", async () => {
    mocks.group.mockResolvedValue({ ...pristine, status: "ACTIVE" });
    await expect(deleteTargetGroupPermanently(confirmed)).rejects.toMatchObject({ status: 409 });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it.each(Object.keys(pristine._count))("protects existing %s without disclosing count", async (key) => {
    mocks.group.mockResolvedValue({ ...pristine, _count: { ...pristine._count, [key]: 7 } });
    await expect(deleteTargetGroupPermanently(confirmed)).rejects.toMatchObject({
      status: 409, message: "Zielgruppe kann nicht endgültig entfernt werden. Bitte archivieren.",
    });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("blocks nested and campaign/template references using exact tenant JSON filters", async () => {
    for (const ref of [mocks.refs, mocks.template, mocks.group]) {
      ref.mockResolvedValueOnce({ id: "not-disclosed" });
      if (ref === mocks.group) {
        // First query is the group, second is the reverse nested lookup.
        mocks.group.mockReset();
        mocks.group.mockResolvedValueOnce(pristine).mockResolvedValueOnce({ id: "not-disclosed" });
      }
      await expect(deleteTargetGroupPermanently(confirmed)).rejects.toMatchObject({ status: 409 });
    }
    const filter = { path: ["components"], array_contains: [{ savedTargetGroupIds: [input.targetGroupId] }] };
    expect(mocks.refs).toHaveBeenCalledWith({ where: { tenantId: input.tenantId, audienceSpecJson: filter }, select: { id: true } });
    expect(mocks.template).toHaveBeenCalledWith({ where: { tenantId: input.tenantId, audienceSpecJson: filter }, select: { id: true } });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects unsupported group definitions without inspecting references", async () => {
    mocks.group.mockResolvedValue({ ...pristine, ruleJson: { schemaVersion: 2,
      audience: { composition: "UNION", components: [{ sponsor: { allActiveSponsors: true } }] } } });
    await expect(getTargetGroupDeletionImpact(input)).rejects.toMatchObject({ status: 404 });
    expect(mocks.refs).not.toHaveBeenCalled();
  });

  it("rejects stale or missing confirmations before mocked delete", async () => {
    await expect(deleteTargetGroupPermanently({ ...confirmed, version: "" })).rejects.toMatchObject({ status: 400 });
    await expect(deleteTargetGroupPermanently({ ...confirmed, version: "2026-12-27T01:00:00Z" })).rejects.toMatchObject({ status: 409 });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("scopes compare-and-swap and atomic minimal audit (mocked, no record deletion)", async () => {
    await deleteTargetGroupPermanently(confirmed);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
    expect(mocks.delete).toHaveBeenCalledWith({
      where: { id: input.targetGroupId, tenantId: input.tenantId, status: "ARCHIVED", updatedAt },
    });
    expect(mocks.audit).toHaveBeenCalledWith({ data: expect.objectContaining({
      tenantId: input.tenantId, actorUserId: input.userId, entityId: input.targetGroupId, action: "DELETE",
      beforeJson: undefined, afterJson: undefined,
    }) });
  });

  it("does not emit success audit after stale CAS or late authority loss", async () => {
    mocks.delete.mockResolvedValueOnce({ count: 0 });
    await expect(deleteTargetGroupPermanently(confirmed)).rejects.toMatchObject({ status: 409 });
    mocks.auth.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(deleteTargetGroupPermanently(confirmed)).rejects.toMatchObject({ status: 403 });
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
