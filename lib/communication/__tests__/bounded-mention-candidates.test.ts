import { beforeEach, expect, it, vi } from "vitest";
import { listMentionCandidatesForTenant } from "../mention-candidates";

const db = vi.hoisted(() => ({ findMany: vi.fn(), tenant: vi.fn(), sponsor: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { tenantMembership: { findMany: db.findMany } } }));
vi.mock("@/lib/tenants/require-tenant", () => ({ requireTenant: db.tenant }));
vi.mock("@/lib/communication/sponsor-internal-comment-mentions", () => ({
  listSponsorInternalCommentMentionCandidates: db.sponsor,
}));

const club = { id: "club-a", key: "qa" };
const row = (i: number, displayName: string | null = null) => ({
  user: { id: String(i), firstName: "Test", lastName: "Person" + i, email: "test" + i + "@example.invalid",
    person: displayName ? { displayName, firstName: "First", lastName: "Last" } : null },
});
beforeEach(() => vi.resetAllMocks());

it("opens a 1,000-person picker with just twelve rows and no redundant tenant lookup", async () => {
  const rows = Array.from({ length: 1000 }, (_, i) => row(i));
  db.findMany.mockImplementation(({ take, skip }) => rows.slice(skip, skip + take));
  expect(await listMentionCandidatesForTenant(club, "  ")).toHaveLength(12);
  expect(db.tenant).not.toHaveBeenCalled();
  expect(db.findMany).toHaveBeenCalledTimes(1);
  expect(db.findMany.mock.calls[0][0]).toMatchObject({
    take: 12, skip: 0, where: { tenantId: club.id, isActive: true,
      user: { isActive: true, userRoles: { some: { tenantId: club.id } } } },
  });
});

it("finds a full display name past intermediate account matches without exposing hidden account names", async () => {
  db.findMany.mockResolvedValueOnce(Array.from({ length: 60 }, (_, i) => row(i, "Other Person")))
    .mockResolvedValueOnce([row(60, "Test Person 60")]);
  expect(await listMentionCandidatesForTenant(club, "test per")).toEqual([
    { id: "60", firstName: "Test", lastName: "Person 60", email: "test60@example.invalid" },
  ]);
  expect(db.findMany.mock.calls[1][0]).toMatchObject({ take: 60, skip: 60 });
  expect(db.findMany.mock.calls[0][0].where.user.OR).toContainEqual({
    person: { is: { tenantId: club.id, OR: expect.arrayContaining([
      { displayName: { contains: "test", mode: "insensitive" } },
    ]) } },
  });
});

it("escapes LIKE wildcards while preserving single-character search", async () => {
  db.findMany.mockResolvedValueOnce([row(1, "Test_Name Person"), row(2)]);
  expect((await listMentionCandidatesForTenant(club, "_")).map(c => c.id)).toEqual(["1"]);
  expect(db.findMany.mock.calls[0][0].where.user.OR[0].firstName.contains).toBe("\\_");
});

it("keeps sponsor visibility rules separate", async () => {
  db.sponsor.mockResolvedValueOnce([]);
  await listMentionCandidatesForTenant(club, "ab", { targetType: "SPONSOR_ORGANISATION" });
  expect(db.sponsor).toHaveBeenCalledWith(club.id, club.key, "ab");
  expect(db.findMany).not.toHaveBeenCalled();
});
