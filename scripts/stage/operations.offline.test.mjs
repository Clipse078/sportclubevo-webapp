// Render the real form to get its bound server action, then exercise it with
// the stock ledger and PostgreSQL transactions. No actual authentication.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { disposable, bind } from "./offline-db.mjs";
import Operations from "../../lib/club-operations/Operations";
import { TemplatePanel } from "../../lib/club-operations/TemplatePanel";
import { inventoryNotices, requestNotices } from "../../lib/club-operations/operation-feedback";
import { saveInventory } from "../../lib/club-operations/inventory-actions";
import { available } from "../../lib/club-operations/workflows";
import { prisma } from "../../lib/db/prisma";

const m = vi.hoisted(() => ({
  user: "applicant", club: "one", action: null, beforeWrite: null,
  assign: null, create: null, edit: null, people: false,
  read: vi.fn(), write: vi.fn(), transaction: vi.fn(), teams: true,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect() { throw new Error("saved"); },
  notFound() { throw new Error("404"); },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $queryRaw: m.read, $executeRaw: m.write, $transaction: m.transaction,
  user: {
    findMany: async () => ["applicant","reviewer","other"].map(id => ({id, firstName: "Test", lastName: id})),
    findFirst: async ({ where }) => ({ id: where.id }),
  },
  tenant: { findFirst: async ({ where }) => ["one", "two"].includes(where.id) ? { key: where.id } : null },
  tenantMembership: { findFirst: async ({ where }) =>
    ["one", "two"].includes(where.tenantId) && ["applicant", "reviewer", "other"].includes(where.userId)
      ? { id: "fixture-membership" } : null },
  userRole: {
    findMany: async ({ where }) => [{
      userId: where.userId, tenantId: m.club,
      role: { key: "fixture-manager", isSystem: false, rolePermissions:
        ["targets.manage", ...(m.teams ? ["teams.view"] : []), ...(m.people ? ["people.view"] : [])]
          .map(key => ({ permission: { key, scope: "TENANT" } })) },
    }],
    findFirst: async () => ({ id: "fixture-role" }),
  },
  userPermissionOverride: { findMany: async () => [] },
  team: { findFirst: async () => ({ id: "junior", name: "Junior" }) },
  person: { findFirst: async ({ where }) =>
    where.id === "staff" && where.tenantId === "one" && where.isActive ? { id: "staff" } : null },
}}));
vi.mock("@/components/ui/page", () => ({ PageShell: ({ children }) => children }));
vi.mock("@/lib/club-operations/access", () => ({
  operator: async () => ({ user: m.user, t: m.club }),
  inventoryContext: async () => ({
    user: m.user, t: m.club, today: "2026-12-26", zone: "UTC", teams: m.teams, people: m.people,
  }),
  activeAdmin: t => ({ tenant: t }),
  operationTime: () => new Intl.DateTimeFormat("de-CH", { timeZone: "UTC" }),
}));
vi.mock("@/lib/club-operations/OperationForm", () => ({
  OperationForm({ action, children }) { m.assign ??= action; m.action = action; return children; },
}));
vi.mock("@/lib/club-operations/TemplateEditor", () => ({
  TemplateEditor({ initial, save }) { if (initial) m.edit = save; else m.create = save; return null; },
  TemplateHistory: () => null, Questions: () => null,
}));
vi.mock("@/lib/club-operations/consent-review", () => ({ canAudit: async () => false }));
vi.mock("@/lib/club-operations/material-options", () => ({
  requestOptions: vi.fn(),
  materialOptions: async () => ({ articles: [], teams: [{ id: "junior", name: "Junior" }],
    offers: [{ id: "ball", name: "Ball · Halle", free: 6 }] }),
}));

let db;
beforeAll(async () => {
  db = await disposable(`
    CREATE TABLE "Tenant"(id text PRIMARY KEY);
    INSERT INTO "Tenant" VALUES ('one'),('two');
  `, "20261225204500_club_operations", "20261225211800_operation_templates");
});
afterAll(async () => db?.close());

const form = fields => {
  const data = new FormData();
  data.set("_inline", "yes");
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const saved = result => expect(result).rejects.toThrow(/^saved$/);
const application = {
  action: "send", title: "Anfrage", note: "Test", category: "Sport", reviewer: "reviewer",
  team: "junior", article: "ball", quantity: "3", due: "2027-01-15",
};
const decision = (decision = "approved") => form({ action: "review", reason: "Test", decision });
const stock = (version, fields) => saveInventory("one", m.user, "ball", version, form(fields));
const records = async kind => (await db.query(
  'SELECT * FROM "ClubOperation" WHERE tenant=$1 AND kind=$2 ORDER BY revision',
  ["one", kind],
)).rows;
async function show(user, item = "request") {
  m.user = user;
  m.action = null;
  renderToStaticMarkup(await Operations({ kind: "request", item }));
  expect(m.action).toBeTypeOf("function");
  return m.action;
}

beforeEach(async () => {
  m.beforeWrite = null;
  m.user = "applicant";
  m.teams = true;
  m.people = false;
  m.club = "one";
  m.read.mockImplementation(bind(db).$queryRaw);
  m.write.mockImplementation(bind(db).$executeRaw);
  m.transaction.mockImplementation(async task => {
    const before = m.beforeWrite;
    m.beforeWrite = null;
    if (before) await before();
    // Real ledger SQL plus the same synthetic directory delegates in
    // the transaction; the separate authority suite uses actual Prisma.
    return db.transaction(tx => task({ ...prisma, ...bind(tx) }));
  });
  // Separate per-test database schema without truncating any tables.
  const schema = "test_" + crypto.randomUUID().replaceAll("-", "");
  await db.exec(`CREATE SCHEMA ${schema}; SET search_path TO ${schema}, public;
    CREATE TABLE "ClubOperation" (LIKE public."ClubOperation" INCLUDING ALL);
    CREATE TABLE "OperationTemplate" (LIKE public."OperationTemplate" INCLUDING ALL)`);
  await saved(stock(0, { action: "edit", title: "Ball", location: "Halle", total: "6", minimum: "2" }));
  await db.query(`INSERT INTO "ClubOperation"(tenant, kind, id, revision, body, actor, action)
    VALUES ('one','request','request',1,$1::jsonb,'applicant','Test')`, [JSON.stringify({
    owner: "applicant", title: "Anfrage", category: "Sport", note: "Test", reason: "", reviewer: "", state: "draft",
  })]);
});

test("corrections, resubmission, single issue, partial return and outstanding quantity", async () => {
  await expect(show("reviewer")).rejects.toThrow("404");
  const draft = await show("applicant");
  await saved(draft(form(application)));
  await saved((await show("reviewer"))(decision("returned")));
  await saved((await show("applicant"))(form({ ...application, note: "Ergänzt" })));
  const approve = await show("reviewer");
  await saved(approve(decision()));
  expect(await approve(decision())).toMatchObject({ stale: true });
  const applications = await records("request");
  expect(applications.map(row => row.body.state)).toEqual(["draft","submitted","returned","submitted","approved"]);
  expect(applications[2].body.reason).toBe("Test");
  const issued = await records("stock");
  expect(issued).toHaveLength(2);
  expect(available(issued[1].body.stock)).toBe(3);
  await saved(stock(2, { action: "return", holder: "team:junior", quantity: "1", returnDue: application.due }));
  const returned = (await records("stock")).at(-1);
  expect(available(returned.body.stock)).toBe(4);
  expect(returned.body.lots).toEqual([{ holder: "team:junior", quantity: 2, due: application.due }]);
});

test("another stock movement wins after approval validation, rolling the entire decision back", async () => {
  await saved((await show("applicant"))(form(application)));
  const approve = await show("reviewer");
  m.beforeWrite = () => saved(stock(1, { action: "issue", holder: "team:junior", due: application.due, quantity: "5" }));
  expect(await approve(decision())).toMatchObject({ stale: true });
  expect((await records("request")).map(row => row.body.state)).toEqual(["draft","submitted"]);
  const ledger = await records("stock");
  expect(ledger).toHaveLength(2);
  expect(available(ledger[1].body.stock)).toBe(1);
});

test("foreign tenant, uninvolved user, grant loss and rejection never issue stock", async () => {
  await saved((await show("applicant"))(form(application)));
  m.club = "two";
  await expect(show("reviewer")).rejects.toThrow("404");
  m.club = "one";
  await expect(show("other")).rejects.toThrow("404");
  const approve = await show("reviewer");
  m.teams = false;
  await expect(approve(decision())).rejects.toThrow("404");
  m.teams = true;
  await saved(approve(decision("rejected")));
  expect((await records("request")).at(-1).body).toMatchObject({ state: "rejected", reason: "Test" });
  expect(await records("stock")).toHaveLength(1);
});

test("permission lost between preview and append leaves request and stock intact", async () => {
  await saved((await show("applicant"))(form(application)));
  const approve = await show("reviewer");
  m.beforeWrite = () => { m.teams = false; };
  await expect(approve(decision())).rejects.toThrow("404");
  expect((await records("request")).map(row => row.body.state)).toEqual(["draft","submitted"]);
  expect(await records("stock")).toHaveLength(1);
});

test("versioned group assignment rolls back a replay and validates the original questions", async () => {
  m.user = "reviewer";
  const templates = async () => {
    m.assign = m.create = m.edit = null;
    const people = ["applicant", "reviewer", "other"].map(id => ({ id, firstName: "Test", lastName: id }));
    renderToStaticMarkup(await TemplatePanel({ t: m.club, user: m.user, people, expanded: true }));
  };
  const fields = {
    title: "Hallenbelegung", instructions: "Test", label0: "Datum", type0: "date", required0: "on",
  };
  await templates();
  await saved(m.create(form(fields)));
  await templates();
  const batch = form({ owner: "applicant", batch: "yes" });
  batch.append("owner", "other");
  await saved(m.assign(batch));
  expect(await m.assign(batch)).toMatchObject({ stale: true });
  await saved(m.edit(form({ ...fields, label0: "Menge", type0: "number" })));
  await templates();
  await saved(m.assign(form({ owner: "applicant" })));
  const drafts = (await records("request")).filter(r => r.body.sheet);
  expect(drafts).toHaveLength(3);
  const first = drafts.filter(r => r.body.sheet.template.version === 1);
  expect(first.map(r => r.body.owner).sort()).toEqual(["applicant", "other"]);
  expect(drafts.find(r => r.body.sheet.template.version === 2).body.sheet.template.definition.fields[0].type)
    .toBe("number");
  const id = first.find(r => r.body.owner === "applicant").id;
  await expect(show("other", id)).rejects.toThrow("404");
  await expect(show("reviewer", id)).rejects.toThrow("404");
  const submit = await show("applicant", id);
  const payload = { action: "send", reviewer: "reviewer", answer0: "2027-01-04" };
  expect(await submit(form({ ...payload, answer0: "42" }))).toMatchObject({ message: requestNotices.template });
  expect(await submit(form(payload))).toMatchObject({ message: requestNotices.confirmation });
  await saved(submit(form({ ...payload, acknowledge: "yes" })));
  const received = (await records("request")).find(r => r.id === id && r.revision === 2);
  expect(received.body).toMatchObject({
    state: "submitted", reviewer: "reviewer",
    sheet: { acknowledged: true, answers: ["2027-01-04"], template: { version: 1 } },
  });
  await saved((await show("reviewer", id))(decision()));
  expect(await records("stock")).toHaveLength(1);
});

test("a named loan, damaged return, loss, repair and stocktake keep the ledger balanced", async () => {
  const holder = "person:staff";
  const issue = { action: "issue", holder, due: "2027-01-15", quantity: "3" };
  expect(await stock(1, issue)).toMatchObject({ message: inventoryNotices.holder });
  m.people = true;
  expect(await stock(1, { ...issue, holder: "person:foreign" })).toMatchObject({ message: inventoryNotices.holder });
  await saved(stock(1, { action: "edit", title: "Ball", variant: "4", location: "Halle", category: "Sport",
    minimum: "2", responsible: holder, total: "999" }));
  await saved(stock(2, issue));
  expect(await stock(2, issue)).toMatchObject({ stale: true });
  expect(await stock(3, { action: "archive" })).toMatchObject({ message: inventoryNotices.open });
  const returned = { holder, quantity: "1", returnDue: issue.due };
  expect(await stock(3, { ...returned, action: "missing" })).toMatchObject({ message: inventoryNotices.reason });
  await saved(stock(3, { ...returned, action: "broken", movementNote: "Defekt" }));
  await saved(stock(4, { ...returned, action: "missing", movementNote: "Verloren" }));
  m.people = false;
  expect(await stock(5, { ...returned, action: "return" })).toMatchObject({ message: inventoryNotices.holder });
  m.people = true;
  await saved(stock(5, { ...returned, action: "return" }));
  expect(await stock(6, { action: "archive" })).toMatchObject({ message: inventoryNotices.open });
  await saved(stock(6, { action: "repair", quantity: "1" }));
  const count = { action: "count", quantity: "4", confirmCount: "yes" };
  expect(await stock(7, count)).toMatchObject({ message: inventoryNotices.reason });
  await saved(stock(7, { ...count, movementNote: "Kontrollzählung" }));
  await saved(stock(8, { action: "archive" }));
  await saved(stock(9, { action: "restore" }));
  const log = await records("stock");
  expect(log.map(row => available(row.body.stock))).toEqual([6,6,3,3,3,4,5,4,4,4]);
  expect(log.at(-1).body).toMatchObject({ archived: false, variant: "4", responsible: holder,
    lastCount: "2026-12-26", stock: { total: 4, repair: 0, loans: {} } });
});
