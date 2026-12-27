import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ access: vi.fn(), replace: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/permissions/require-platform-api-permission", () => ({ requirePlatformApiPermission: mocks.access }));
vi.mock("@/lib/roles/platform-mutations", () => ({ setPlatformUserRoles: mocks.replace }));
vi.mock("@/lib/audit/security-events", () => ({ auditRejectedPrivilegedAction: mocks.audit }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
import { PUT } from "../route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ ok: true, actorUserId: "synthetic-admin" });
  mocks.replace.mockResolvedValue({ roleIds: [] });
});
const context = { params: Promise.resolve({ userId: "synthetic-user" }) };
const request = (body: string) => new NextRequest("http://localhost/api/test", { method: "PUT", body });

it.each(["null", "{}", "{", '{"roleIds":null}', '{"roleIds":[null]}', '{"roleIds":[""]}',
  '{"roleIds":[" a"]}', '{"roleIds":["a","a"]}'])(
  "rejects invalid replacement %s without removing existing roles", async (body) => {
    const response = await PUT(request(body), context);
    expect(response.status).toBe(400);
    expect(mocks.replace).not.toHaveBeenCalled();
  },
);
it.each(['{"roleIds":[]}','{"roleIds":[],"expectedRoleIds":null}','{"roleIds":[],"expectedRoleIds":["a","a"]}'])(
  "requires a valid reviewed role list: %s", async body => {
    expect((await PUT(request(body), context)).status).toBe(400);
    expect(mocks.replace).not.toHaveBeenCalled();
  },
);
it("allows a deliberately requested empty list to reach the existing server protection", async () => {
  expect((await PUT(request('{"roleIds":[],"expectedRoleIds":["existing"]}'), context)).status).toBe(200);
  expect(mocks.replace).toHaveBeenCalledWith({ userId: "synthetic-user", roleIds: [], expectedRoleIds: ["existing"], actorUserId: "synthetic-admin" });
});
