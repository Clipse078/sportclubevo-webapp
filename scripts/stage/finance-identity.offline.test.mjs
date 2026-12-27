// One disposable synthetic database; no connection to hosted STAGE/PROD.
// Only session and tenant lookup are mocked; all grant predicates use Prisma.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
import { resolveFinanceIdentity } from "../../lib/finance/server/finance-identity";
import { canViewFinanceBudgetMeasures, canViewFinanceActualMeasures, canViewFinanceForecastMeasures } from "../../lib/finance/finance-authorization";
import { authorize } from "../../lib/finance/invoicing/service";
const mock = vi.hoisted(() => ({ db: null, user: null, tenant: { id: "fictional-a", key: "fictional-a" } }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return mock.db; } }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: async () => ({ user: mock.user }) }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: async () => mock.tenant }));
let fixture, db;
const tenantId = "fictional-a";
const session = (id, extras = {}) => ({ id, activeTenantId: tenantId, permissionKeys: [P.FINANCE_VIEW, P.FINANCE_ADMIN], ...extras });
const access = (id, mode = "action", extras = {}) => {
  mock.user = session(id, extras);
  return resolveFinanceIdentity(mode);
};
beforeAll(async () => {
  fixture = await accessDatabase();
  db = mock.db = fixture.db;
  await db.tenant.createMany({ data: [tenantId, "fictional-b"].map(id => ({ id, key: id, name: id })) });
  const ids = ["viewer","operator","outdated","blocked","foreign","scoped","template","denied","actor","budget-denied"];
  await db.user.createMany({ data: ids.map(id => ({ id, email: id+"@example.invalid", firstName: "Fictional", lastName: id, passwordHash: "!", isActive: id !== "blocked" })) });
  await db.tenantMembership.createMany({ data: ids.map(userId => ({ userId, tenantId: userId === "foreign" ? "fictional-b" : tenantId })) });
  await db.orgUnit.create({ data: { id: "unit", tenantId, key: "unit", name: "Fictional unit" } });
  await db.permission.createMany({ data: [P.FINANCE_VIEW,P.FINANCE_ADMIN,P.FINANCE_BUDGET_VIEW].map(key => ({ id:key,key,name:key,module:"FINANCE",grantableByAdmin:true })) });
  await db.role.createMany({ data: [
    { id:"reader", key:"reader", name:"Reader" }, { id:"admin", key:"admin", name:"Admin" }, { id:"template-role", key:"template", name:"Template", isTemplate:true },
    { id:"foreign-role",key:"foreign",name:"Foreign",tenantId:"fictional-b" },
  ].map(row=>({ scope:"TENANT",tenantId,...row })) });
  await db.rolePermission.createMany({ data: [
    ...["reader","admin","template-role","foreign-role"].map(roleId => ({ roleId,permissionId:P.FINANCE_VIEW })),
    { roleId:"admin",permissionId:P.FINANCE_ADMIN },
  ] });
  await db.userRole.createMany({ data: [
    { userId:"viewer",roleId:"reader" }, { userId:"operator",roleId:"admin" }, { userId:"outdated",roleId:"admin" },
    { userId:"blocked",roleId:"admin" }, { userId:"budget-denied",roleId:"admin" }, { userId:"denied",roleId:"admin" }, {userId:"actor",roleId:"admin"},
    { userId:"scoped",roleId:"admin",orgUnitId:"unit",scopeMode:"THIS_ORG_UNIT" },
    { userId:"template",roleId:"template-role" }, { userId:"foreign",roleId:"foreign-role",tenantId:"fictional-b" },
  ].map(row=>({ tenantId,...row })) });
  await db.userPermissionOverride.createMany({ data: [{ tenantId,userId:"denied",permissionId:P.FINANCE_ADMIN,effect:"DENY" },{tenantId,userId:"budget-denied",permissionId:P.FINANCE_BUDGET_VIEW,effect:"DENY"}] });
});
afterAll(async () => fixture?.close());
test("existing grants preserved, invoice rights require active finance admin, DENY wins", async () => {
  const viewer = await access("viewer");
  expect([...viewer.ctx.permissionKeys]).toEqual([P.FINANCE_VIEW]);
  expect(()=>authorize(viewer.ctx)).toThrow();
  const operator = await access("operator");
  expect(()=>authorize(operator.ctx)).not.toThrow();
  const denied = await access("denied");
  expect(denied.ctx.deniedPermissionKeys.has(P.FINANCE_ADMIN)).toBe(true);
  expect(()=>authorize(denied.ctx)).toThrow();
});
test("membership, disabled account, unit assignments and templates cannot substitute for tenant grants", async () => {
  for(const id of ["blocked","foreign","scoped","template"])
    await expect(access(id)).rejects.toMatchObject({ status:403 });
});
test("real revocation and membership change are observed without JWT refresh", async () => {
  const before=await access("outdated");
  expect(()=>authorize(before.ctx)).not.toThrow();
  await db.userPermissionOverride.create({ data:{tenantId,userId:"outdated",permissionId:P.FINANCE_VIEW,effect:"DENY"} });
  await expect(access("outdated")).rejects.toMatchObject({ status:403 });
  await db.tenantMembership.updateMany({ where:{tenantId,userId:"operator"},data:{isActive:false} });
  await expect(access("operator")).rejects.toMatchObject({ status:403 });
});
test("impersonated read only uses target rights, not actor; mutations fail",async()=>{
  const read=await access("actor","read",{effectiveUserId:"viewer",actorUserId:"actor",isImpersonating:true});
  expect(read.ctx.userId).toBe("viewer");
  expect([...read.ctx.permissionKeys]).toEqual([P.FINANCE_VIEW]);
  await expect(access("actor","action",{effectiveUserId:"viewer",actorUserId:"actor",isImpersonating:true})).rejects.toMatchObject({status:403});
});

test("persisted individual budget denial suppresses derived forecasts while allowing actuals",async()=>{
  const {ctx}=await access("budget-denied");
  expect(ctx.deniedPermissionKeys.has(P.FINANCE_BUDGET_VIEW)).toBe(true);
  expect(canViewFinanceBudgetMeasures(ctx)).toBe(false);
  expect(canViewFinanceForecastMeasures(ctx)).toBe(false);
  expect(canViewFinanceActualMeasures(ctx)).toBe(true);
});
