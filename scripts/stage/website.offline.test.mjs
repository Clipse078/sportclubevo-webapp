// Real review SQL and bound panel actions. Synthetic organisation and sessions.
// No publication adapter, private data or network.
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { bind, disposable } from "./offline-db.mjs";
import { WebsiteReviewPanel } from "../../lib/org/WebsiteReviewPanel";
import { source, reviewTimeline } from "../../lib/org/website-review";
import { navigationGroups, reviewedStructure } from "../../lib/org/website-projection";

const m = vi.hoisted(() => ({
  actor: "editor", tenant: "club", member: true, panel: null, record: null, read: vi.fn(), write: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound() { throw new Error("404"); },
  redirect(url) { throw new Error(url.includes("stale=1") ? "stale" : "saved"); },
}));
vi.mock("@/lib/org/season-source", () => ({
  orgSeasons: async () => [{ id: "season", name: "Testsaison", startDate: new Date("2026-06-01") }],
}));
vi.mock("@/lib/org/SeasonAssignments", () => ({ SeasonAssignments: () => null }));
vi.mock("@/lib/org/WebsitePreview", () => ({
  WebsitePreview(props) { m.panel = props; return null; },
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireActiveTenantId: async () => m.tenant }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({
  getRequestAuthSession: async () => ({ user: { id: m.actor } }),
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: async () => ({ tenant: ["org.manage", "teams.view", "website.manage"] }),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $queryRaw: m.read, $executeRaw: m.write,
  user: { findFirst: async () => m.member ? { id: m.actor } : null },
  orgUnit: { findMany: async () => [
    { id: "unit0", parentId: null, name: "Verein", updatedAt: new Date(0) },
    { id: "unit1", parentId: "unit0", name: "Nachwuchs", updatedAt: new Date(0) },
  ] },
  teamSeason: { findMany: async () => [m.record] },
} }));

let db;
beforeAll(async () => {
  db = await disposable(`
    CREATE TABLE "Tenant"(id text PRIMARY KEY, timezone text);
    INSERT INTO "Tenant" VALUES ('club','UTC'),('other','UTC');
    CREATE TABLE "Season"(id text PRIMARY KEY);
    INSERT INTO "Season" VALUES ('season'),('earlier');
  `, "20261225212000_org_website_review");
});
afterAll(async () => db?.close());
beforeEach(async () => {
  m.tenant = "club";
  m.member = true;
  m.record = {
    id: "linkID", teamId: "teamID", displayName: "Junioren", websiteVisible: true, updatedAt: new Date(0),
    team: { websiteVisible: true, updatedAt: new Date(0) },
    orgUnits: [
      { tenantId: "club", orgUnit: { tenantId: "club" }, orgUnitId: "unit0", isPrimary: false, displayOrder: 0, updatedAt: new Date(0) },
      { tenantId: "club", orgUnit: { tenantId: "club" }, orgUnitId: "unit1", isPrimary: true, displayOrder: 1, updatedAt: new Date(0) },
    ],
  };
  m.read.mockImplementation(bind(db).$queryRaw);
  m.write.mockImplementation(bind(db).$executeRaw);
  await db.exec("BEGIN");
  return async () => { await db.exec("ROLLBACK"); };
});

async function show(actor) {
  m.actor = actor;
  m.panel = null;
  renderToStaticMarkup(await WebsiteReviewPanel({ season: "season", stale: false }));
  expect(m.panel).toBeTruthy();
  return m.panel;
}
const select = () => {
  const form = new FormData();
  form.append("units", "unit0");
  form.append("units", "unit1");
  form.append("teams", "linkID");
  return form;
};
const checked = key => {
  const form = new FormData();
  form.set(key, "yes");
  return form;
};
const saved = action => expect(action).rejects.toThrow(/^saved$/);
const inspect = () => source("club","season");
const timeline = () => reviewTimeline("club", "editor", "season");

test("one team per primary path, independent review, withdrawal and season isolation", async () => {
  await saved((await show("editor")).save(select()));
  expect((await show("editor")).approve).toBeUndefined();
  const review = await show("reviewer");
  await saved(review.approve(checked("checkedLabels")));
  await expect(review.approve(checked("checkedLabels"))).rejects.toThrow("stale");
  const { units, teams, last, fresh } = await inspect();
  expect(fresh).toBe(true);
  const tree = reviewedStructure(units, teams, last);
  expect(navigationGroups(tree)).toEqual([{ path: ["Verein","Nachwuchs"], teams: ["Junioren"] }]);
  expect(JSON.stringify(last.snapshot)).not.toMatch(/unit0|unit1|linkID|teamID|editor|reviewer|sourceVersion/);
  expect((await source("club","earlier")).last).toBeUndefined();
  expect((await source("other","season")).last).toBeUndefined();
  await saved((await show("editor")).withdraw(checked("withdraw")));
  const current = await inspect();
  expect(reviewedStructure(current.units, current.teams, current.last)).toBeNull();
  const events = await timeline();
  expect(events.map(row => row.event)).toEqual(["Freigabe zurückgezogen", "Freigabe", "Entwurf"]);
  expect(JSON.stringify(events)).not.toMatch(/Junioren|unit1|linkID|editor|reviewer|sourceVersion/);
});

test("opt-out and restored visibility invalidate the previous approval until reviewed again", async () => {
  await saved((await show("editor")).save(select()));
  await saved((await show("reviewer")).approve(checked("checkedLabels")));
  m.record.team.websiteVisible = false;
  m.record.team.updatedAt = new Date(1000);
  const hidden = await inspect();
  expect(reviewedStructure(hidden.units, hidden.teams, hidden.last)).toBeNull();
  m.record.team.websiteVisible = true;
  m.record.team.updatedAt = new Date(2000);
  expect((await inspect()).fresh).toBe(false);
  expect((await show("editor")).withdraw).toBeUndefined();
  m.record.displayName = "Junioren Neu";
  await saved((await show("editor")).save(select()));
  expect((await inspect()).comparison).toMatchObject({ revision: 2, structureChanged: true });
});

test("ambiguous primary assignment, role loss and a foreign tenant cannot save the open draft", async () => {
  const draft = await show("editor");
  m.record.orgUnits[0].isPrimary = true;
  await expect(draft.save(select())).rejects.toThrow("stale");
  m.record.orgUnits[0].isPrimary = false;
  m.member = false;
  await expect(draft.save(select())).rejects.toThrow("404");
  m.member = true;
  m.tenant = "other";
  await expect(draft.save(select())).rejects.toThrow("404");
  expect(await timeline()).toEqual([]);
});

test("foreign secondary ownership blocks draft without disclosing its identity", async () => {
  const draft = await show("editor");
  m.record.orgUnits[0].orgUnit = { tenantId: "other" };
  await expect(draft.save(select())).rejects.toThrow("stale");
  const current = await inspect();
  expect(current.teams[0].ownershipConflict).toBe(true);
  expect(current.teams[0].orgUnits).not.toContainEqual(expect.objectContaining({ orgUnitId: "unit0" }));
  expect(await timeline()).toEqual([]);
});
