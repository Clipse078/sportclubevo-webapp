// With the same NODE_PATH as verify-org-hub-offline.mjs, run
// node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs
// Only session, framework and account lookups are faked. The case SQL and
// revision constraints run against the actual migration in memory.
import { bind, disposable } from "./offline-db.mjs";
import { beforeAll, afterAll, beforeEach, expect, test, vi } from "vitest";
import { caseContext, summaries, ticket, getCategories } from "../../lib/discipline/store";
import { saveCase, compareCorrection, saveCategories } from "../../lib/discipline/save";

const session = vi.hoisted(() => ({
  tenant: "one", actor: "alpha", members: [], query: vi.fn(), execute: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound() { throw new Error("404"); },
  redirect() { throw new Error("saved"); },
}));
vi.mock("@/lib/permissions/tenant-administration", () => ({ TENANT_ADMINISTRATION_PERMISSIONS: ["admin"] }));
vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: async () => ({ user: { id: session.actor } }),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireActiveTenantId: async () => session.tenant }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenant: { findUnique: async () => ({ timezone: "Europe/Zurich" }) },
    user: { findMany: async ({ where }) => session.members
      .filter(id => !where.id || where.id.in.includes(id))
      .map(id => ({ id, firstName: "Test", lastName: id })) },
    $queryRaw: session.query, $executeRaw: session.execute,
  },
}));

let db;
beforeAll(async () => {
  db = await disposable('CREATE TABLE "Tenant"(id text PRIMARY KEY); INSERT INTO "Tenant" VALUES (\'one\'),(\'two\')',
    "20261225210500_discipline_revisions", "20261225212900_discipline_categories");
});
afterAll(async () => db?.close());
beforeEach(() => {
  session.tenant = "one";
  session.actor = "alpha";
  session.members = ["alpha", "beta", "gamma"];
  session.query.mockReset().mockImplementation(bind(db).$queryRaw);
  session.execute.mockReset().mockImplementation(bind(db).$executeRaw);
});

const input = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const report = { title: "Nur Test", facts: "Fiktiv", category: "Material", occurred: "2020-01-01" };
const change = (id, rev, action, fields = {}) =>
  saveCase(session.tenant, session.actor, id, rev, "", input({ action, ...fields }));
const save = (...args) => expect(change(...args)).rejects.toThrow(/^saved$/);
const rows = async () => summaries(await caseContext());
const read = async id => ticket(await caseContext(), id);

test("same ID in two tenants, no incidental access to content, totals or history", async () => {
  const id = crypto.randomUUID();
  await save(id, 0, "create", report);
  await save(id, 1, "edit", { ...report, facts: "Fiktive Korrektur" });
  expect(await compareCorrection("one", "alpha", id, 2, 2)).toMatchObject([
    { before: "Fiktiv", after: "Fiktive Korrektur" },
  ]);
  expect((await rows()).find(row => row.id === id)).not.toHaveProperty("facts");
  for (const [tenant, actor] of [["one", "beta"], ["two", "alpha"]]) {
    session.tenant = tenant;
    session.actor = actor;
    expect((await rows()).some(row => row.id === id)).toBe(false);
    await expect(read(id)).rejects.toThrow("404");
    await expect(compareCorrection(tenant, actor, id, 2, 2)).rejects.toThrow("404");
    await expect(change(id, 2, "note", { reason: "Test" })).rejects.toThrow("404");
  }
  await save(id, 0, "create", { ...report, title: "Anderer Verein" });
  expect((await read(id)).history).toHaveLength(1);
  session.tenant = "one";
  const first = await read(id);
  expect(first.body.title).toBe(report.title);
  expect(first.history).toHaveLength(2);
});

test("delegation, result, review, closure, revocation and re-opening preserve an ordered audit trail", async () => {
  const id = crypto.randomUUID();
  await save(id, 0, "create", report);
  await save(id, 1, "triage", { priority: "urgent", reason: "Abklärung", due: "2020-01-03" });
  await save(id, 2, "assign", { owner: "alpha", committee: "beta" });
  await save(id, 3, "add", { measure: "Test", deadline: "2020-01-02", responsible: "beta" });
  session.actor = "beta";
  const find = async () => (await rows()).find(row => row.id === id);
  expect(await find()).toMatchObject({ mine: 1, pending: 1, mineDue: "2020-01-02" });
  expect(await change(id, 4, "complete", { index: "0" })).toContain("Fallleitung");
  await save(id, 4, "sendResult", { index: "0", result: "Rückmeldung" });
  session.actor = "alpha";
  expect(await find()).toMatchObject({ awaiting: 1, reviewDue: "2020-01-02" });
  expect(await change(id, 5, "close", { reason: "Test" })).toContain("Massnahmen");
  await save(id, 5, "complete", { index: "0" });
  await save(id, 6, "close", { reason: "Geprüft" });
  await save(id, 7, "archive");
  await save(id, 8, "revoke", { reader: "beta", reason: "Auftrag beendet" });
  session.actor = "beta";
  expect(await find()).toBeUndefined();
  await expect(read(id)).rejects.toThrow("404");
  await expect(change(id, 8, "note", { reason: "Veraltet" })).rejects.toThrow("404");
  session.actor = "alpha";
  await save(id, 9, "reopen", { reason: "Weitere Prüfung" });
  const latest = await read(id);
  expect(latest.body).toMatchObject({ state: "active", readers: ["alpha"], measures: [{ done: true }] });
  expect(latest.history.map(h => h.revision)).toEqual([10,9,8,7,6,5,4,3,2,1]);
  expect(latest.history.every(h => Number.isFinite(Date.parse(h.changed)))).toBe(true);
  expect(latest.history.find(h => h.revision === 5).actor).toBe("beta");
});

test("a change in access between detail and history prevents a stale response", async () => {
  const id = crypto.randomUUID();
  await save(id, 0, "create", report);
  await save(id, 1, "assign", { owner: "alpha", committee: "beta" });
  session.actor = "beta";
  const before = await caseContext();
  session.query.mockImplementationOnce(async (...args) => {
    const rows = await bind(db).$queryRaw(...args);
    session.actor = "alpha";
    await save(id, 2, "assign", { owner: "alpha" });
    session.actor = "beta";
    return rows;
  });
  await expect(ticket(before, id)).rejects.toThrow("404");
  expect((await rows()).some(row => row.id === id)).toBe(false);
});

test("two requests observing one version cannot both append", async () => {
  const id = crypto.randomUUID();
  await save(id, 0, "create", report);
  const results = await Promise.allSettled(["A", "B"].map(reason => change(id, 1, "note", { reason })));
  expect(results.filter(x => x.status === "rejected" && x.reason.message === "saved")).toHaveLength(1);
  expect(results.filter(x => x.status === "fulfilled" && x.value.includes("geändert"))).toHaveLength(1);
  expect((await read(id)).history).toHaveLength(2);
});

test("category conflicts and club switch do not reveal private categories", async () => {
  const data = input({ categories: "Sport\nMaterial" });
  await expect(saveCategories("one", "alpha", 0, data)).rejects.toThrow("saved");
  expect(await saveCategories("one", "alpha", 0, data)).toContain("geändert");
  expect(await getCategories(await caseContext())).toEqual({ version: 1, categories: ["Sport", "Material"] });
  session.tenant = "two";
  expect((await getCategories(await caseContext())).version).toBe(0);
});

test("a previously visible case never contributes to the queue after revocation, even at volume", async () => {
  session.actor = "gamma";
  const before = (await rows()).length;
  await db.exec(`
    INSERT INTO "DisciplineRevision"(tenant,id,revision,actor,action,body)
    SELECT tenant_id, ('b394125b-21b1-41e3-b758-' || lpad(n::text,12,'0'))::uuid, 1, 'alpha', 'Test',
      jsonb_build_object('creator','alpha','owner','alpha','readers',jsonb_build_array('alpha','gamma'),
        'state','active','title',tenant_id,'category','Test','occurred','2020-01-01',
        'facts','details_hidden','due','','measures',jsonb_build_array(jsonb_build_object(
          'title','task_hidden','due','2020-01-03','done',false,'responsible','gamma')))
    FROM generate_series(1,500) n CROSS JOIN (VALUES ('one'), ('two')) clubs(tenant_id);

    INSERT INTO "DisciplineRevision"(tenant,id,revision,actor,action,body)
    SELECT tenant,id,2,'alpha','Test',body || '{"title":"hidden","readers":["alpha"]}'::jsonb
    FROM "DisciplineRevision" WHERE tenant='one' AND id::text LIKE 'b394125b-21b1-41e3-b758-%'
      AND right(id::text,4)::int>250;
  `);
  const visible = await rows();
  expect(visible).toHaveLength(before + 250);
  const items = visible.filter(row => row.id.startsWith("b394125b-21b1-41e3-b758-"));
  expect(items).toHaveLength(250);
  expect(items.every(row => row.mine === 1 && row.pending === 1 && row.title === "one")).toBe(true);
  expect(JSON.stringify(items)).not.toContain("hidden");
});
