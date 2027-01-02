import { expect, it, vi } from "vitest";
import { resolvePersonalActionsModuleCapabilities, resolvePersonalParticipationNavCapability, loadPersonalActionsModuleCapabilities } from "../access";
import { getRenderLinkedPerson } from "@/lib/people/render-linked-person";

const reads = vi.hoisted(() => ({
  render: 1,
  query: vi.fn().mockResolvedValue([]),
  requirements: vi.fn().mockResolvedValue(0),
  loadRequirements: vi.fn(),
}));
vi.mock("@/lib/tasks/visibility", () => {
  throw new Error("The navigation module must not import the task row authorization graph");
});
vi.mock("@/lib/db/prisma", () => ({ prisma: { $queryRaw: reads.query } }));
vi.mock("../sources/requirement-obligations", () => {
  reads.loadRequirements();
  return { countOpenRequirementObligationsForUser: reads.requirements };
});

// Model one render with React's argument identity semantics.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: (read: (...args: unknown[]) => unknown) => {
    const entries: { render: number; args: unknown[]; result: unknown }[] = [];
    return (...args: unknown[]) => {
      const hit = entries.find(e => e.render === reads.render && e.args.length === args.length &&
        args.every((arg, index) => Object.is(arg, e.args[index])));
      if (hit) return hit.result;
      const result = read(...args);
      entries.push({ render: reads.render, args, result });
      return result;
    };
  },
}));

it("shares the shell and inbox participation read only for the same tenant and user", async () => {
  reads.query.mockResolvedValueOnce([{ firstName: " Fixture ", lastName: " Member ", imageUrl: null, capable: true }]);
  const scope = { tenantId: "club", userId: "member" };
  const shell = resolvePersonalParticipationNavCapability({ ...scope });
  const profile = getRenderLinkedPerson(scope.tenantId, scope.userId);
  expect(reads.loadRequirements).not.toHaveBeenCalled();
  const inbox = loadPersonalActionsModuleCapabilities({ ...scope, permissionKeys: [] });
  expect(await shell).toBe(true);
  expect((await profile).profile).toEqual({ firstName: "Fixture", lastName: "Member", imageUrl: null });
  expect((await inbox).personalInbox).toBe(true);
  expect(reads.requirements).toHaveBeenCalledWith("club", "member");
  expect(reads.query).toHaveBeenCalledOnce();
  expect(await resolvePersonalParticipationNavCapability({ ...scope, tenantId: "other" })).toBe(false);
  expect(await resolvePersonalParticipationNavCapability({ ...scope, userId: "other" })).toBe(false);
  expect(reads.query).toHaveBeenCalledTimes(3);
  reads.render++;
  // A new render must re-read a revoked/unlinked person; no instance cache.
  expect(await resolvePersonalParticipationNavCapability(scope)).toBe(false);
  expect((await getRenderLinkedPerson(scope.tenantId, scope.userId)).profile).toBeNull();
  expect(reads.query).toHaveBeenCalledTimes(4);
});
it("checks the exact view key without loading task row authorization for shell navigation", () => {
  const capabilities = (permissionKeys: readonly string[]) => resolvePersonalActionsModuleCapabilities({
    tenantId: "club", userId: "member", permissionKeys,
    participationNavCapable: false, requirementRecipientCapable: false,
  });
  expect(capabilities(["tasks.manage", "tasks.view_all"]).taskManagement).toBe(false);
  expect(capabilities(["tasks.view"]).taskManagement).toBe(true);
});
