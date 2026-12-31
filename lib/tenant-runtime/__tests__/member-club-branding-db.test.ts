// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { client } from "../../../apps/mobile/client.js";
import { readMemberClubBranding } from "../member-club-branding";

const red = { id: "r", name: "Red", key: "red" };
const blue = { id: "b", name: "Blue", key: "blue" };
const user = { id: "member", activeTenantId: red.id, activeMembershipId: "red-member" };
const branding = { primaryColor: "#bb0011", secondaryColor: "#001122", logoUrl: "/red.png" };
const expected = { ...red, ...branding, membership: user.activeMembershipId, userId: user.id };
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  await db.tenant.createMany({ data: [{ ...red, ...branding }, { ...blue, primaryColor: "#0000ff" }] });
  await db.user.createMany({ data: ["member", "other"].map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: "Member", passwordHash: "fixture",
  })) });
  await db.tenantMembership.createMany({ data: [
    { id: "red-member", tenantId: red.id, userId: user.id },
    { id: "blue-member", tenantId: blue.id, userId: user.id },
    { id: "other-member", tenantId: red.id, userId: "other" },
  ] });
}, 60000);

afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(async () => {
  const db = fixture.db;
  await db.user.updateMany({ data: { isActive: true } });
  await db.tenantMembership.updateMany({ data: { isActive: true } });
  await db.tenant.update({ where: { id: red.id }, data: { status: "ACTIVE", ...branding } });
});

it("exposes only the member's current club branding to the client without a management role", async () => {
  const result = await readMemberClubBranding(fixture.db, user);
  expect(result).toStrictEqual({ status: 200, body: expected });
  if (result.status !== 200) throw Error("Expected club");
  const mobile = client(async input => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/auth/session") return Response.json({ user: { ...user, availableTenants: [blue, red] } });
    if (path === "/api/mobile/club") return Response.json(result.body);
    expect(path).toBe("/api/mobile/work");
    return Response.json({ tenantId: red.id, membership: expected.membership, userId: user.id, items: [] });
  });
  expect(await mobile.load()).toMatchObject({
    theme: { bg: branding.primaryColor }, accent: branding.secondaryColor,
    logo: "https://stage.sportclubevo.com/red.png", count: 0,
  });
});

it("selects the other club only with its own active membership", async () => {
  const switched = { ...user, activeTenantId: blue.id, activeMembershipId: "blue-member" };
  expect(await readMemberClubBranding(fixture.db, switched)).toStrictEqual({
    status: 200, body: {
      ...blue, userId: user.id, membership: "blue-member", logoUrl: null,
      primaryColor: "#0000ff", secondaryColor: null,
    },
  });
});

it.each([null, undefined, {}, { id: "" }])("returns no club for an absent account %j", async absent => {
  expect(await readMemberClubBranding(fixture.db, absent)).toEqual({ status: 401 });
});

it.each([
  { activeMembershipId: null }, { activeTenantId: null },
  { activeMembershipId: "blue-member" }, { activeTenantId: blue.id },
  { activeMembershipId: "other-member" }, { id: "other" },
  { isImpersonating: true }, { actorUserId: "other" }, { effectiveUserId: "other" },
])("denies a substituted or incomplete identity %j", async overrides => {
  expect(await readMemberClubBranding(fixture.db, { ...user, ...overrides })).toEqual({ status: 403 });
});

it.each(["membership", "user", "INACTIVE", "ARCHIVED"] as const)(
  "denies the next read after revocation of %s even with a second valid membership", async change => {
    const db = fixture.db;
    expect(await readMemberClubBranding(db, user)).toEqual({ status: 200, body: expected });
    if (change === "membership") {
      await db.tenantMembership.update({ where: { id: user.activeMembershipId }, data: { isActive: false } });
    } else if (change === "user") {
      await db.user.update({ where: { id: user.id }, data: { isActive: false } });
    } else {
      await db.tenant.update({ where: { id: red.id }, data: { status: change } });
    }
    expect(await readMemberClubBranding(db, user)).toEqual({ status: 403 });
  },
);

it("omits invalid legacy values without rewriting any settings", async () => {
  const db = fixture.db;
  const invalid = { primaryColor: "broken", secondaryColor: "#xyz", logoUrl: "//elsewhere.invalid/image" };
  await db.tenant.update({ where: { id: red.id }, data: invalid });
  expect(await readMemberClubBranding(db, user)).toEqual({
    status: 200, body: { ...expected, primaryColor: null, secondaryColor: null, logoUrl: null },
  });
  expect(await db.tenant.findUnique({ where: { id: red.id } })).toMatchObject(invalid);
});
