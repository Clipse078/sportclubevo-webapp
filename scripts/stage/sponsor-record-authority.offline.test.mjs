// Actual Prisma resolver and sponsor transaction authority in an in-memory
// synthetic database. No recipient access, transport, network or live grants.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { hasSponsorRecordSendAuthority, hasSponsorRecordViewAuthority } from "../../lib/communication/sponsor/sponsor-record-delivery-guard";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";

vi.mock("server-only", () => ({}));
let fixture, db;
const scope = { tenantId: "club", tenantKey: "club", actorUserId: "synthetic", targetId: "not-needed" };
const send = local => db.$transaction(tx => hasSponsorRecordSendAuthority(tx, local ?? scope), { isolationLevel: "Serializable" });
const view = () => db.$transaction(tx => hasSponsorRecordViewAuthority(tx, scope), { isolationLevel: "Serializable" });

beforeAll(async () => {
  fixture = await accessDatabase();
  db = fixture.db;
  await db.tenant.createMany({ data: ["club", "foreign"].map(id => ({ id, key: id, name: id })) });
  await db.user.create({ data: { id: "synthetic", email: "synthetic@example.invalid", passwordHash: "!", firstName:"Test", lastName:"Only" } });
  await db.tenantMembership.create({ data: { userId: "synthetic", tenantId: "club" } });
  const keys = [P.SPONSORING_MANAGE, P.SPONSORING_VIEW, P.COMMUNICATION_INBOX_REPLY, P.COMMUNICATION_INBOX_VIEW];
  await db.permission.createMany({ data: keys.map(key => ({ id:key, key, name:key, module:"USERS", grantableByAdmin:true })) });
  await db.role.createMany({ data: [
    { id:"admin", key:"club_admin__club", name:"Test system admin", scope:"TENANT", tenantId:"club", isSystem:true },
    { id:"reply", key:"synthetic-reply", name:"Test inbox", scope:"TENANT", tenantId:"club" },
  ] });
  await db.rolePermission.createMany({ data: [P.COMMUNICATION_INBOX_REPLY, P.COMMUNICATION_INBOX_VIEW].map(permissionId => ({ roleId:"reply", permissionId })) });
  await db.userRole.createMany({ data: ["admin", "reply"].map(roleId => ({ userId:"synthetic", roleId, tenantId:"club" })) });
});
afterAll(async () => fixture?.close());

test("existing canonical admin fallback works with inbox authority, but explicit revocation is final", async () => {
  expect(await send()).toBe(true);
  expect(await view()).toBe(true);
  const deny = await db.userPermissionOverride.create({ data: { tenantId:"club", userId:"synthetic", permissionId:P.SPONSORING_MANAGE, effect:"DENY" } });
  try {
    expect(await send()).toBe(false);
    expect(await view()).toBe(false);
  } finally { await db.userPermissionOverride.delete({ where:{ id:deny.id } }); }
  expect(await send()).toBe(true);
});

test("malformed, template or retired admin roles and missing tenant membership cannot provide fallback", async () => {
  for (const data of [{ isSystem:false }, { isTemplate:true }, { isArchived:true }]) {
    await db.role.update({ where:{ id:"admin" }, data });
    try { expect(await send()).toBe(false); }
    finally { await db.role.update({ where:{ id:"admin" }, data:{ isSystem:true, isTemplate:false, isArchived:false } }); }
  }
  expect(await send({ ...scope, tenantId:"foreign", tenantKey:"foreign" })).toBe(false);
  await db.tenantMembership.update({ where:{ tenantId_userId:{ tenantId:"club", userId:"synthetic" } }, data:{ isActive:false } });
  try { expect(await send()).toBe(false); }
  finally { await db.tenantMembership.update({ where:{ tenantId_userId:{ tenantId:"club", userId:"synthetic" } }, data:{ isActive:true } }); }
  expect(await send()).toBe(true);
});
