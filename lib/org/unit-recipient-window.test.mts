import {beforeEach, expect, test, vi} from "vitest";
import {activeAudienceUnitWhere, resolveOrgUnitAudiencePersonIds} from "@/lib/requirements/requirement-audience-resolvers";

const db = vi.hoisted(() => ({
  units: vi.fn(), memberships: vi.fn(), people: vi.fn(),
}));
vi.mock("@/lib/org/target-group-resolver", () => ({resolveTargetGroup: vi.fn()}));
vi.mock("@/lib/db/prisma", () => ({prisma: {
  orgUnit: {findMany: db.units},
  orgUnitMembership: {findMany: db.memberships},
  person: {findMany: db.people},
}}));

const now = new Date("2026-12-25T23:00:00Z");
const unit = {id: "u", tenantId: "a", status: "ACTIVE", archivedAt: null};
beforeEach(() => {
  vi.resetAllMocks();
  db.units.mockResolvedValue([unit]);
  db.people.mockResolvedValue([{id: "p"}]);
});

test("unit audience requires start <= instant < end, including open-ended appointments", async () => {
  db.memberships.mockResolvedValue([{personId: "p", userId: null}, {userId: "login", personId: null}]);
  expect(await resolveOrgUnitAudiencePersonIds("a", ["u", "u"], now)).toEqual(["p"]);
  expect(db.units.mock.calls[0][0].where).toEqual({...activeAudienceUnitWhere("a"), id: {in: ["u"]}});
  expect(db.memberships.mock.calls[0][0].where).toEqual({
    orgUnitId: {in: ["u"]}, tenantId: "a", status: "ACTIVE", orgUnit: activeAudienceUnitWhere("a"),
    AND: [
      {OR: [{startsAt: null}, {startsAt: {lte: now}}]},
      {OR: [{endsAt: null}, {endsAt: {gt: now}}]},
      {OR: [{personId: null}, {person: {tenantId: "a", isActive: true, tenant: {status: "ACTIVE"}}}]},
      {OR: [{userId: null}, {user: {isActive: true, tenantMemberships: {some: {tenantId: "a", isActive: true, tenant: {status: "ACTIVE"}}}}}]},
    ],
  });
  expect(db.people.mock.calls[0][0].where).toEqual({tenantId: "a", isActive: true, userId: {in: ["login"]}, user: {isActive: true, tenantMemberships: {some: {tenantId: "a", isActive: true, tenant: {status: "ACTIVE"}}}}});
});

test("foreign, missing, archived and inactive selectors stop before any membership lookup", async () => {
  for (const rows of [[], [{...unit, tenantId: "b"}], [{...unit, archivedAt: now}], [{...unit, status: "INACTIVE"}]]) {
    db.units.mockResolvedValueOnce(rows);
    await expect(resolveOrgUnitAudiencePersonIds("a", ["u"], now)).rejects.toThrow("INVALID_ORG_UNIT_AUDIENCE");
  }
  expect(db.memberships).not.toHaveBeenCalled();
  expect(db.people).not.toHaveBeenCalled();
});

test("a mismatched combined person/login row contributes neither identity", async () => {
  db.memberships.mockResolvedValue([{personId: "wrong", userId: "login", person: {userId: "different"}}, {personId: "same", userId: "login", person: {userId: "login"}}]);
  expect(await resolveOrgUnitAudiencePersonIds("a", ["u"], now)).toEqual(["same"]);
  expect(db.people).not.toHaveBeenCalled();
});
