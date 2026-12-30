import { beforeEach, expect, it, vi } from "vitest";
import { readNativeAssignedTasks } from "../native-assigned-tasks";

const mocks = vi.hoisted(() => ({
  context: vi.fn(), findMany: vi.fn(), active: vi.fn(), confirmation: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { task: { findMany: mocks.findMany } } }));
vi.mock("@/lib/auth/active-tenant-membership", () => ({ isOwnAccountMembershipActive: mocks.active }));
vi.mock("@/lib/tasks/confirmed-assigned-task", () => ({
  confirmedNativeTaskWhere: () => ({}),
  liveNativeTaskContext: mocks.context,
  nativeTaskConfirmation: mocks.confirmation,
  NATIVE_ASSIGNED_TASK_CAP: 30,
  ownTaskConfirmationSelect: () => ({}),
}));

const scope = { tenantId: "club", userId: "member", membershipId: "membership" };
const context = (ids: string[]) => ({ auth: { memberOrgUnitIds: ids } });
const rows = [
  { id: "private", orgUnitId: null },
  { id: "current", orgUnitId: "current" },
  { id: "revoked", orgUnitId: "revoked" },
];
beforeEach(() => {
  vi.resetAllMocks();
  mocks.context.mockResolvedValueOnce(context(["current", "revoked"]))
    .mockResolvedValueOnce(context(["current", "revoked"]));
  mocks.findMany.mockResolvedValueOnce(rows.map(({ id }) => ({ id }))).mockResolvedValueOnce(rows);
  mocks.active.mockResolvedValue(true);
  mocks.confirmation.mockImplementation((_scope, row) => ({ id: row.id }));
});

it("does not expose projected cards after the final live permission check denies", async () => {
  mocks.context.mockResolvedValueOnce(null);
  expect(await readNativeAssignedTasks(scope)).toEqual([]);
  expect(mocks.confirmation).not.toHaveBeenCalled();
  expect(mocks.context).toHaveBeenCalledTimes(3);
});

it("removes only cards in a revoked organisation while keeping still-authorised cards", async () => {
  mocks.context.mockResolvedValueOnce(context(["current"]));
  expect(await readNativeAssignedTasks(scope)).toEqual([{ id: "private" }, { id: "current" }]);
  expect(mocks.findMany).toHaveBeenCalledTimes(2);
  expect(mocks.confirmation).toHaveBeenCalledTimes(2);
});

it("does not expose any projected cards after final membership loss", async () => {
  mocks.context.mockResolvedValueOnce(context(["current", "revoked"]));
  mocks.active.mockResolvedValue(false);
  expect(await readNativeAssignedTasks(scope)).toEqual([]);
  expect(mocks.confirmation).not.toHaveBeenCalled();
});
