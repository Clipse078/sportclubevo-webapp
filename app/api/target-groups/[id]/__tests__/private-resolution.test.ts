import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  access: vi.fn(), group: vi.fn(), resolve: vi.fn(),
}));
vi.mock("@/lib/permissions/require-api-tenant-context", () => ({ requireApiTenantPermissionContext: mocks.access }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { targetGroup: { findFirst: mocks.group } } }));
vi.mock("@/lib/org/target-group-resolver", () => ({ resolveTargetGroup: mocks.resolve }));
import { GET } from "../members/route";
import { POST } from "../resolve/route";

const context = { params: Promise.resolve({ id: "tg-a" }) };
const req = new Request("http://localhost/api/target-groups/tg-a/members");
const result = {
  targetGroupId: "tg-a", memberCount: 1, resolvedAt: "2026-12-27T00:00:00Z",
  userIds: [], personIds: ["p-a"],
  members: [{ personId: "p-a", displayName: "Synthetic", email: "synthetic@example.test" }],
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ ok: true, context: { tenantId: "a", permissionKeys: ["org.view"] } });
  mocks.group.mockResolvedValue({ id: "tg-a", name: "Synthetic", ruleJson: { type: "personIds", value: ["p-a"] } });
  mocks.resolve.mockResolvedValue(result);
});
describe("Target group previews: explicit private contact permission", () => {
  for (const [name, handler] of [["members", GET], ["resolve", POST]] as const) {
    it(`${name}: denies untrusted actor before any lookup`, async () => {
      mocks.access.mockResolvedValue({ ok: false, status: 403, error: "Forbidden" });
      expect((await handler(req, context)).status).toBe(403);
      expect(mocks.group).not.toHaveBeenCalled();
      expect(mocks.resolve).not.toHaveBeenCalled();
    });
    it(`${name}: exact tenant and active ownership, private/no-store, emails stripped`, async () => {
      const response = await handler(req, context);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(mocks.group).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "tg-a", tenantId: "a", status: "ACTIVE" } }));
      expect(mocks.resolve).toHaveBeenCalledWith("tg-a", "a");
      const body = await response.json();
      expect((body.result ?? body).members[0].email).toBeNull();
    });
    it(`${name}: explicit contact read right permits same-tenant email`, async () => {
      mocks.access.mockResolvedValue({ ok: true, context: { tenantId: "a", permissionKeys: ["org.view", "people.contact.view"] } });
      const body = await (await handler(req, context)).json();
      expect((body.result ?? body).members[0].email).toBe("synthetic@example.test");
    });
    it(`${name}: missing or foreign group is not resolved`, async () => {
      mocks.group.mockResolvedValue(null);
      expect((await handler(req, context)).status).toBe(404);
      expect(mocks.resolve).not.toHaveBeenCalled();
    });
  }
});

for (const [name, handler] of [["members", GET], ["resolve", POST]] as const) {
  it(`${name}: rejects a saved sponsor group before generic member resolution`,async()=>{
    mocks.group.mockResolvedValue({id:"tg-a",name:"Synthetic",ruleJson:{
      schemaVersion:2,audience:{composition:"UNION",components:[{sponsor:{allActiveSponsors:true}}]},
      resolverClause:{type:"personIds",value:["p-a"]},
    }});
    expect((await handler(req,context)).status).toBe(404);
    expect(mocks.resolve).not.toHaveBeenCalled();
  });
  it(`${name}: rejects disclosure after the caller's active permission is lost`,async()=>{
    mocks.access.mockResolvedValueOnce({ok:true,context:{tenantId:"a",actorUserId:"fictional",permissionKeys:["org.view"]}})
      .mockResolvedValueOnce({ok:false,status:403,error:"Forbidden"});
    expect((await handler(req,context)).status).toBe(403);
  });
}
