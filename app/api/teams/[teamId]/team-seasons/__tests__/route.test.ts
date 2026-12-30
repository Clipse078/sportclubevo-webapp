import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  permission: vi.fn(), team: vi.fn(), season: vi.fn(), existing: vi.fn(), create: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission: mocks.permission }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  team: { findFirst: mocks.team }, season: { findUnique: mocks.season },
  teamSeason: { findUnique: mocks.existing, create: mocks.create },
}}));
vi.mock("@/lib/audit/log-action", () => ({ logAction: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { POST } from "../route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.permission.mockResolvedValue({ ok: true, session: { user: { id: "actor", activeTenantId: "club" } } });
  mocks.team.mockResolvedValue({ id: "team", name: "Example", slug: "example" });
  mocks.season.mockResolvedValue({ id: "season", key: "2026", name: "2026" });
  mocks.existing.mockResolvedValue(null);
  mocks.create.mockResolvedValue({ id: "created" });
});
function request(extra: Record<string, unknown>) {
  return new NextRequest("http://localhost/api/teams/team/team-seasons", { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ seasonId: "season", displayName: "Example", ...extra }),
  });
}
describe("CR028 legacy team-season publication opt-in", () => {
  it.each([{}, { websiteVisible: "false", infoboardVisible: "true" }, { websiteVisible: 1, infoboardVisible: {} }])("does not publish omitted or malformed opt-ins (%j)", async extra => {
    const res = await POST(request(extra), { params: Promise.resolve({ teamId: "team" }) });
    expect(res.status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ websiteVisible: false, infoboardVisible: false }) }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ afterJson: expect.objectContaining({ websiteVisible: false, infoboardVisible: false }) }));
  });
  it("only publishes the explicitly enabled channel", async () => {
    expect((await POST(request({ websiteVisible: true, infoboardVisible: false }), { params: Promise.resolve({ teamId: "team" }) })).status).toBe(201);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ websiteVisible: true, infoboardVisible: false }) }));
  });
  it("does not create a foreign team season", async () => {
    mocks.team.mockResolvedValue(null);
    expect((await POST(request({ websiteVisible: true }), { params: Promise.resolve({ teamId: "foreign" }) })).status).toBe(404);
    expect(mocks.team).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "foreign", tenantId: "club" } }));
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
