import { expect, it, vi } from "vitest";
import { enrichMeetingSubEntitiesWithPersonLabels, withMeetingOwnerImages } from "../enrich-meeting-sub-entities";

const findMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { person: { findMany } } }));

it("uses a tenant-scoped batch and clears photos when a linked person is unavailable", async () => {
  findMany.mockResolvedValue([{ id: "p", displayName: "Lisa", imageUrl: "/lisa.jpg" }]);
  const row = { id: "a", name: "Lisa", role: null, userId: null, status: "INVITED" as const, personId: "p" };
  const result = await enrichMeetingSubEntitiesWithPersonLabels("club", {
    participants: [row, { ...row, id: "b", personId: "hidden", imageUrl: "/old.jpg" }],
    actions: [], decisions: [], agendaItems: [],
  });
  expect(findMany).toHaveBeenCalledTimes(1);
  expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { tenantId: "club", isActive: true, id: { in: ["p", "hidden"] } },
  }));
  expect(result.participants.map(p => p.imageUrl)).toEqual(["/lisa.jpg", null]);
  expect(await withMeetingOwnerImages("club", [{ ownerPersonId: "p" }, { ownerPersonId: null }]))
    .toEqual([{ ownerPersonId: "p", ownerImageUrl: "/lisa.jpg" }, { ownerPersonId: null, ownerImageUrl: null }]);
});
