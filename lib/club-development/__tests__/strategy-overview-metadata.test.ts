import { expect, it, vi } from "vitest";
import { loadStrategyOverview } from "../strategy-overview";

const targets = vi.hoisted(() => vi.fn(async () => []));
const links = vi.hoisted(() => vi.fn(async () => []));
const metadata = vi.hoisted(() => vi.fn(async () => []));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    target: { findMany: targets },
    initiativeTargetLink: { findMany: links },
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

it("bounds department reads before fetching goal details and skips empty departments", async () => {
  vi.clearAllMocks();
  const actor = { tenantId: "synthetic", permissionKeys: ["targets.view"] } as unknown as Parameters<typeof loadStrategyOverview>[0];
  expect(await loadStrategyOverview(actor, { ids: new Set(), limit: 3 })).toEqual({ targets: [] });
  for (const read of [targets, links, metadata]) expect(read).not.toHaveBeenCalled();

  const ids = Array.from({ length: 1000 }, (_, i) => String(i));
  await loadStrategyOverview(actor, { ids: new Set(ids), limit: 3 });
  expect(targets).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "synthetic", id: { in: ids } } }));
  for (const read of [links, metadata]) {
    expect(read).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "synthetic", targetId: { in: ids } } }));
  }
});
