import { expect, it, vi, beforeEach } from "vitest";
import { memberPage } from "../member-page-read";

const membership = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { personMembership: membership } }));
vi.mock("@/lib/db/preview-capacity", () => ({ capacityPreview: () => false }));
vi.mock("@/lib/db/shared-club-read", () => ({ sharedClubRead: (load: unknown) => load }));

const where = { tenantId: "qa", person: { tenantId: "qa" }, memberNumber: { contains: "123" } };
beforeEach(() => vi.resetAllMocks());

it.each([0, 1, 29])("skips a second read for %i matches on the first page", async count => {
  const entries = Array.from({ length: count }, (_, id) => ({ id }));
  membership.findMany.mockResolvedValue(entries);
  expect(await memberPage(where, "bad")).toEqual({ page: 1, pages: 1, entries, count });
  expect(membership.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 0, take: 30 }));
  expect(membership.count).not.toHaveBeenCalled();
});

it.each([[30, "1", 1], [1000, "1", 1], [1000, "2", 2], [1000, "99", 34]])(
  "preserves exact counts and page bounds for %i records at page %s", async (count, input, page) => {
    const skip = (page - 1) * 30;
    const entries = Array.from({ length: Math.min(count - skip, 30) }, (_, id) => ({ id: skip + id }));
    membership.count.mockResolvedValue(count);
    membership.findMany.mockResolvedValue(entries);
    expect(await memberPage(where, input)).toEqual({ count, pages: Math.ceil(count / 30), page, entries });
    expect(membership.count).toHaveBeenCalledWith({ where });
    expect(membership.findMany).toHaveBeenCalledTimes(1);
    expect(membership.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip, take: 30 }));
  },
);
