import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET as favorites, POST as toggle } from "../route";
import { GET as recent, POST as record } from "../../recent/route";

const m = vi.hoisted(() => ({ access: vi.fn(), favorites: vi.fn(), toggle: vi.fn(), recent: vi.fn(), record: vi.fn() }));
vi.mock("@/lib/workspace/workspace-api-actor", () => ({ requireWorkspaceApiActor: m.access }));
vi.mock("@/lib/workspace/collaboration/favorites-service", () => ({ listWorkspaceFavorites: m.favorites, toggleWorkspaceFavorite: m.toggle }));
vi.mock("@/lib/workspace/collaboration/recent-service", () => ({ listWorkspaceRecent: m.recent, recordWorkspaceRecentAccess: m.record }));
const scope = { "x-sce-workspace-tenant": "tenant", "x-sce-workspace-actor": "actor" };
const request = (method: "GET" | "POST", headers = scope, body?: string) => new NextRequest("http://localhost/api/workspace/favorites", { method, headers, body });
beforeEach(() => {
  vi.resetAllMocks();
  m.access.mockResolvedValue({ ok: true, tenantId: "tenant", actorUserId: "actor", actor: {} });
  m.favorites.mockResolvedValue([]);
  m.recent.mockResolvedValue([]);
});
it("all list reads and denied scopes are private no-store; stale bound tenant or actor cannot read or mutate", async () => {
  for (const route of [favorites, recent]) {
    const allowed = await route(request("GET"));
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("cache-control")).toBe("private, no-store");
    const forbidden = await route(request("GET", { ...scope, "x-sce-workspace-tenant": "old" }));
    expect(forbidden.status).toBe(403);
    expect(forbidden.headers.get("cache-control")).toBe("private, no-store");
  }
  for (const route of [toggle, record]) {
    const forbidden = await route(request("POST", { ...scope, "x-sce-workspace-actor": "old" }, '{"resourceType":"DOCUMENT","resourceId":"doc"}'));
    expect(forbidden.status).toBe(403);
  }
  expect(m.favorites).toHaveBeenCalledTimes(1);
  expect(m.recent).toHaveBeenCalledTimes(1);
  expect(m.toggle).not.toHaveBeenCalled();
  expect(m.record).not.toHaveBeenCalled();
});
it("invalid JSON, wrong field types, folder version and oversize IDs fail closed without mutation", async () => {
  for (const route of [toggle, record]) for (const body of ["{", "null", '{"resourceType":"DOCUMENT","resourceId":1}', '{"resourceType":"FOLDER","resourceId":"f","versionId":"v"}', JSON.stringify({ resourceType: "DOCUMENT", resourceId: "a".repeat(201) })]) {
    const result = await route(request("POST", scope, body));
    expect(result.status).toBe(400);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
  }
  expect(m.toggle).not.toHaveBeenCalled();
  expect(m.record).not.toHaveBeenCalled();
});
it("canonical actor is used for unbound older authenticated callers and explicit bound writes", async () => {
  const input = '{"resourceType":"DOCUMENT","resourceId":"doc"}';
  m.toggle.mockResolvedValue({ favorited: true });
  expect((await toggle(request("POST", scope, input))).status).toBe(200);
  expect((await record(request("POST", {} as typeof scope, input))).status).toBe(200);
  expect(m.toggle).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant", userId: "actor", resourceId: "doc" }));
  expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "tenant", userId: "actor", resourceId: "doc" }));
});

it("does not disclose rejected storage details or cache failed reads and writes", async () => {
  const failure = new Error("private database detail");
  m.favorites.mockRejectedValue(failure);
  m.recent.mockRejectedValue(failure);
  m.record.mockRejectedValue(failure);
  m.toggle.mockRejectedValue(failure);
  for (const [route, method] of [[favorites, "GET"], [recent, "GET"], [record, "POST"], [toggle, "POST"]] as const) {
    const result = await route(request(method, scope, method === "POST" ? '{"resourceType":"FOLDER","resourceId":"f"}' : undefined));
    expect(result.status).toBe(route === toggle ? 404 : 500);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.text()).not.toContain(failure.message);
  }
});
