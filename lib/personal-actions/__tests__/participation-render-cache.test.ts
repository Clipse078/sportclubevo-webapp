import { expect, it, vi } from "vitest";
import { resolvePersonalParticipationNavCapability, loadPersonalActionsModuleCapabilities } from "../access";

const reads = vi.hoisted(() => ({
  query: vi.fn().mockResolvedValue([{ capable: false }]),
  requirements: vi.fn().mockResolvedValue(0),
  loadRequirements: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $queryRaw: reads.query } }));
vi.mock("../sources/requirement-obligations", () => {
  reads.loadRequirements();
  return { countOpenRequirementObligationsForUser: reads.requirements };
});

// Model one render with React's argument identity semantics.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: (read: (...args: unknown[]) => unknown) => {
    const entries: { args: unknown[]; result: unknown }[] = [];
    return (...args: unknown[]) => {
      const hit = entries.find(e => e.args.length === args.length &&
        args.every((arg, index) => Object.is(arg, e.args[index])));
      if (hit) return hit.result;
      const result = read(...args);
      entries.push({ args, result });
      return result;
    };
  },
}));

it("shares the shell and inbox participation read only for the same tenant and user", async () => {
  reads.query.mockResolvedValueOnce([{ capable: true }]);
  const scope = { tenantId: "club", userId: "member" };
  const shell = resolvePersonalParticipationNavCapability({ ...scope });
  expect(reads.loadRequirements).not.toHaveBeenCalled();
  const inbox = loadPersonalActionsModuleCapabilities({ ...scope, permissionKeys: [] });
  expect(await shell).toBe(true);
  expect((await inbox).personalInbox).toBe(true);
  expect(reads.requirements).toHaveBeenCalledWith("club", "member");
  expect(reads.query).toHaveBeenCalledOnce();
  expect(await resolvePersonalParticipationNavCapability({ ...scope, tenantId: "other" })).toBe(false);
  expect(await resolvePersonalParticipationNavCapability({ ...scope, userId: "other" })).toBe(false);
  expect(reads.query).toHaveBeenCalledTimes(3);
});