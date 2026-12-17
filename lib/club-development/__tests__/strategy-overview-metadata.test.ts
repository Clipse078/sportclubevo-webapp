import { expect, it, vi } from "vitest";
import { loadStrategyOverview } from "../strategy-overview";

const metadata = vi.hoisted(() => vi.fn(async () => []));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    target: { findMany: async () => [] },
    initiativeTargetLink: { findMany: async () => [] },
    initiative: { findMany: async () => [] },
    clubStrategyFocusTarget: { findMany: metadata },
    orgUnit: { findMany: metadata },
  },
}));
vi.mock("@/lib/visibility/visibility-filter", () => ({
  applyVisibilityFilter: (rows: unknown[]) => rows,
  buildVisibilityWhere: () => ({}),
}));
vi.mock("../club-strategy-service", () => ({}));
vi.mock("../vereinsentwicklung-workspace-progress", () => ({ readGoalWork: async () => vi.fn() }));

it("skips tenant-wide strategy metadata on the combined board and preserves standalone reads", async () => {
  const actor = { tenantId: "synthetic", permissionKeys: ["targets.view"] } as unknown as Parameters<typeof loadStrategyOverview>[0];
  await loadStrategyOverview(actor, undefined, { includeStrategyMetadata: false });
  expect(metadata).not.toHaveBeenCalled();
  await loadStrategyOverview(actor);
  expect(metadata).toHaveBeenCalledTimes(2);
});
