import { EventEmitter } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { request } from "node:https";
import {
  providers,
  providersForTenant,
  startPermission,
  statements,
  permissionValid,
  revoke,
  statementIds,
} from "../blink";
vi.mock("node:https", () => ({ request: vi.fn() }));
vi.mock("@/lib/server/external-side-effect-policy", () => ({
  isExternalSideEffectConfigured: () => true,
}));
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});
const first = { name: "Bank A", id: "A", origin: "https://a.example" };
const second = { name: "Bank B", id: "B", origin: "https://b.example" };
const caller = { ip: "AUTO", agent: "AUTO" };
const link = {
  id: "client",
  permission: "123e4567-e89b-42d3-a456-426614174000",
  provider: "A",
};
function setup(responses: { text: string; cursor?: string }[]) {
  for (const [k, v] of Object.entries({
    ENABLED: "true",
    PROVIDERS: JSON.stringify([first, second]),
    KEY: "test",
    CERT: "test",
    CONSENT: "https://api-qa.np.six-group.com/consent",
    AIS: "https://api-qa.np.six-group.com/ais",
    CALLBACK: "https://club.example/return",
  }))
    vi.stubEnv("SCE_BLINK_" + k, v);
  const calls: {
    path: string;
    headers: Record<string, string>;
    body?: string;
  }[] = [];
  vi.mocked(request).mockImplementation(((
    url: URL,
    options: { headers: Record<string, string> },
    cb: (r: EventEmitter) => void,
  ) => {
    const req = Object.assign(new EventEmitter(), {
      end(body?: string) {
        calls.push({
          path: url.pathname + url.search,
          headers: options.headers,
          body,
        });
        const r = responses.shift()!;
        const res = Object.assign(new EventEmitter(), {
          statusCode: 200,
          headers: { "x-next-cursor": r.cursor },
        });
        cb(res);
        res.emit("data", Buffer.from(r.text));
        res.emit("end");
      },
    });
    return req;
  }) as unknown as typeof request);
  return calls;
}
it("fails closed without activation or for an unknown bank", async () => {
  vi.stubEnv("SCE_BLINK_ENABLED", "false");
  expect(providers()).toEqual([]);
  setup([]);
  await expect(
    startPermission("id", "unknown", "club@example.org", caller),
  ).rejects.toThrow();
  expect(request).not.toHaveBeenCalled();
});
it("limits consent to AIS and pins the redirect to the chosen bank", async () => {
  const text = JSON.stringify({
    permissionId: link.permission,
    authorizationUri: first.origin + "/start",
  });
  const calls = setup([
    { text },
    { text },
    {
      text: JSON.stringify({
        providerId: "A",
        permissionId: link.permission,
        status: "valid",
      }),
    },
    { text: "" },
  ]);
  expect(providers()).toHaveLength(2);
  expect(
    (await startPermission("client", "A", "club@example.org", caller)).bank,
  ).toBe("Bank A");
  expect(JSON.parse(calls[0].body!).scope).toBe("urn:blink:xs2a:ais");
  await expect(
    startPermission("client", "B", "club@example.org", caller),
  ).rejects.toThrow();
  expect(await permissionValid(link, caller)).toBe(true);
  await revoke(link, caller);
});
it("paginates independently using the correct permission and rejects unsafe resource IDs", async () => {
  const calls = setup([
    { text: '{"statements":[{"id":"s1"}]}', cursor: "next" },
    { text: "<first/>" },
    { text: '{"statements":[{"id":"s2"}]}' },
    { text: "<second/>" },
  ]);
  const received = [];
  for await (const xml of statements(link, "2026-02-02", "2026-02-03", caller))
    received.push(xml);
  expect(received).toEqual(["<first/>", "<second/>"]);
  expect(calls[2].path).toContain("cursor=next");
  expect(
    calls.every(
      (c) =>
        c.headers["Permission-ID"] === link.permission &&
        c.headers["X-CorAPI-Target-ID"] === "A",
    ),
  ).toBe(true);
  expect(() => statementIds({ statements: [{ id: "../a" }] })).toThrow();
});

it("limits the Raiffeisen pilot to centrally selected tenants",()=>{
  setup([]);
  const p={...first,name:"Raiffeisen",institution:"raiffeisen"};
  vi.stubEnv("SCE_BLINK_PROVIDERS",JSON.stringify([p]));
  expect(providersForTenant("club")).toEqual([]);
  vi.stubEnv("SCE_BLINK_PROVIDERS",JSON.stringify([{...p,tenantIds:["club"]}]));
  expect(providersForTenant("club")).toHaveLength(1);
  expect(providersForTenant("other")).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});
