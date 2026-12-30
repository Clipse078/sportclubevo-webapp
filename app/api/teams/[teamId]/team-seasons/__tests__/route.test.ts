import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
const mocks = vi.hoisted(() => ({
  permission: vi.fn(), team: vi.fn(), season: vi.fn(), existing: vi.fn(), create: vi.fn(),
  readCreated: vi.fn(), units: vi.fn(), placements: vi.fn(), audit: vi.fn(),
  membership: vi.fn(), rights: vi.fn(), transaction: vi.fn(), refresh: vi.fn(),
}));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: mocks.permission }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: mocks.rights }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
import { POST } from "../route";

const tx = {
  $queryRaw: mocks.membership,
  team: { findFirst: mocks.team }, season: { findUnique: mocks.season },
  teamSeason: { findUnique: mocks.existing, create: mocks.create, findUniqueOrThrow: mocks.readCreated },
  orgUnit: { findMany: mocks.units }, teamSeasonOrgUnit: { createMany: mocks.placements },
};
const user = { id: "actor", activeTenantId: "club", activeMembershipId: "member" };
const team = { id: "team", name: "Example", slug: "example", orgUnitId: "unit-a" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.permission.mockResolvedValue({ ok: true, session: { user } });
  mocks.transaction.mockImplementation(async fn => fn(tx));
  mocks.membership.mockResolvedValue([{ key: "club" }]);
  mocks.rights.mockResolvedValue({ tenant: [PERMISSIONS.TEAMS_MANAGE], denied: new Set() });
  mocks.team.mockResolvedValue(team);
  mocks.season.mockResolvedValue({ id: "season", key: "2026", name: "2026" });
  mocks.existing.mockResolvedValue(null);
  mocks.units.mockResolvedValue([{ id: "unit-a" }]);
  mocks.create.mockResolvedValue({ id: "created" });
  mocks.readCreated.mockResolvedValue({ id: "created", season: { id: "season" } });
});
function request(extra: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/teams/team/team-seasons", { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ seasonId: "season", displayName: "Example", ...extra }),
  });
}
const submit = (extra: Record<string, unknown> = {}, teamId = "team") =>
  POST(request(extra), { params: Promise.resolve({ teamId }) });
describe("CR023/024/028 legacy team-season creation", () => {
  it.each([{}, { websiteVisible: "false", infoboardVisible: "true" }, { websiteVisible: 1, infoboardVisible: {} }])("does not publish omitted or malformed opt-ins (%j)", async extra => {
    const res = await submit(extra);
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ websiteVisible: false, infoboardVisible: false }) }));
    expect(mocks.audit).toHaveBeenCalledWith(tx, expect.objectContaining({ afterJson: expect.objectContaining({ websiteVisible: false, infoboardVisible: false }) }));
    expect(mocks.placements).toHaveBeenCalledWith({ data: [{ tenantId: "club", teamSeasonId: "created", orgUnitId: "unit-a", isPrimary: true, displayOrder: 0 }] });
  });
  it("only publishes the explicitly enabled channel", async () => {
    expect((await submit({ websiteVisible: true, infoboardVisible: false })).status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ websiteVisible: true, infoboardVisible: false }) }));
  });
  it("does not create a foreign team season", async () => {
    mocks.team.mockResolvedValue(null);
    expect((await submit({ websiteVisible: true }, "foreign")).status).toBe(404);
    expect(mocks.team).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "foreign", tenantId: "club" } }));
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("writes ordered unique placements and explicit primary in the live-authority transaction", async () => {
    mocks.units.mockResolvedValue([{ id: "unit-b" }, { id: "unit-a" }]);
    expect((await submit({ orgUnitIds: ["unit-a", "unit-b", "unit-a"], primaryOrgUnitId: "unit-b" })).status).toBe(201);
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
    expect(mocks.placements).toHaveBeenCalledWith({ data: [
      { tenantId: "club", teamSeasonId: "created", orgUnitId: "unit-a", isPrimary: false, displayOrder: 0 },
      { tenantId: "club", teamSeasonId: "created", orgUnitId: "unit-b", isPrimary: true, displayOrder: 1 },
    ] });
    expect(mocks.audit).toHaveBeenCalledWith(tx, expect.objectContaining({ tenantId: "club", actorUserId: "actor",
      afterJson: expect.objectContaining({ orgUnitIds: ["unit-a", "unit-b"], primaryOrgUnitId: "unit-b" }) }));
  });
  it.each([{ orgUnitIds: [] }, { orgUnitIds: ["unit-a", 1] }, { orgUnitIds: ["unit-a"], primaryOrgUnitId: null },
    { orgUnitIds: ["unit-a"], primaryOrgUnitId: "outside" }])("rejects malformed placement (%j)", async extra => {
    expect((await submit(extra)).status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects an absent legacy placement", async () => {
    mocks.team.mockResolvedValue({ ...team, orgUnitId: null });
    expect((await submit()).status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects inactive or foreign placement before any write", async () => {
    mocks.units.mockResolvedValue([]);
    expect((await submit()).status).toBe(400);
    expect(mocks.units).toHaveBeenCalledWith({ where: { id: { in: ["unit-a"] }, tenantId: "club", status: "ACTIVE" }, select: { id: true } });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects revoked membership after the initial permission check", async () => {
    mocks.membership.mockResolvedValue([]);
    expect((await submit()).status).toBe(403);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects fresh denial overriding a cached permission", async () => {
    mocks.rights.mockResolvedValue({ tenant: [PERMISSIONS.TEAMS_MANAGE], denied: new Set([PERMISSIONS.TEAMS_MANAGE]) });
    expect((await submit()).status).toBe(403);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects impersonation without starting a transaction", async () => {
    mocks.permission.mockResolvedValue({ ok: true, session: { user: { ...user, isImpersonating: true } } });
    expect((await submit()).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rejects a duplicate season without writing", async () => {
    mocks.existing.mockResolvedValue({ id: "existing" });
    expect((await submit()).status).toBe(409);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not report success or revalidate on audit failure", async () => {
    mocks.audit.mockRejectedValue(new Error("audit unavailable"));
    expect((await submit()).status).toBe(500);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("maps a concurrent duplicate to a safe conflict", async () => {
    mocks.transaction.mockRejectedValue({ code: "P2002" });
    expect((await submit()).status).toBe(409);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
