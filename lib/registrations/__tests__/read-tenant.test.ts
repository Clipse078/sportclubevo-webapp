import { expect, it, vi } from "vitest";
import { getRegistrationForTenant } from "../queries";
import { listEligibleRegistrationCoordinatorsForTenant } from "../coordinator-queries";
import { getWaitingListScopeOptionsForTenant } from "../waiting-list-scope-options";

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(async (slug: string) => ({ id: "club-" + slug })),
  registration: vi.fn(async () => null),
  memberships: vi.fn(async () => []),
  units: vi.fn(async () => []),
}));

// Model one server render. Ordinary Vitest's React client has no render cache.
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  cache: (fn: (slug: string) => unknown) => {
    const perRender = new Map<string, unknown>();
    return (slug: string) => {
      if (!perRender.has(slug)) perRender.set(slug, fn(slug));
      return perRender.get(slug);
    };
  },
}));
vi.mock("@/lib/tenants/require-tenant", () => ({ requireTenant: mocks.tenant }));
vi.mock("@/lib/db/prisma", () => ({
  moduleReadClient: () => ({ registration: { findFirst: mocks.registration }, teamSeason: { findMany: async () => [] } }),
  prisma: { orgUnit: { findMany: mocks.units }, tenantMembership: { findMany: mocks.memberships } },
}));

it("shares a lookup between detail, assignment and scope options, never between URL clubs", async () => {
  await Promise.all(["a", "b"].flatMap((slug) => [
    getRegistrationForTenant(slug, "trial"),
    listEligibleRegistrationCoordinatorsForTenant(slug),
    getWaitingListScopeOptionsForTenant(slug),
  ]));
  expect(mocks.tenant).toHaveBeenCalledTimes(2);
  for (const tenantId of ["club-a", "club-b"]) {
    for (const read of [mocks.registration, mocks.memberships]) {
      expect(read).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId }) }));
    }
    expect(mocks.units).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ OR: [{ tenantId }, { tenantId: null }] }),
    }));
  }
});
