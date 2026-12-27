/**
 * PERSON-UX-09 — /api/people/[id]/squad-memberships/[squadMemberId] DELETE tests.
 *
 * Covers:
 *  1. Requires people.manage permission
 *  2. Requires active tenant
 *  3. Person not in tenant → 404
 *  4. SquadMember not belonging to person → 404
 *  5. Cross-tenant target rejected (person in different tenant)
 *  6. Successful removal returns 200 with message
 *  7. Person record is never deleted
 *  8. logAction is called with correct metadata
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiPermission: vi.fn(),
  requireApiActiveTenantId: vi.fn(),
  personFindFirst: vi.fn(),
  playerSquadMemberFindFirst: vi.fn(),
  playerSquadMemberDelete: vi.fn(),
  personDelete: vi.fn(),
  auditCreate: vi.fn(),
  tx: vi.fn(),
  freshPermissions: vi.fn(),
  supportsPrimary: vi.fn(),
  readPrimary: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: mocks.requireApiPermission,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  requireApiActiveTenantId: mocks.requireApiActiveTenantId,
}));
vi.mock("@/lib/db/prisma", () => {
  const db = {
    person: { findFirst: mocks.personFindFirst, delete: mocks.personDelete },
    playerSquadMember: { findFirst: mocks.playerSquadMemberFindFirst, delete: mocks.playerSquadMemberDelete },
    auditLog: { create: mocks.auditCreate },
  };
  return { prisma: { ...db, $transaction: (run: (tx: typeof db) => unknown, options: unknown) => mocks.tx(run, options, db) } };
});
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readPermissionBatchSources:mocks.freshPermissions}));
vi.mock("@/lib/teams/roster-primary",()=>({supportsRosterPrimary:mocks.supportsPrimary,readRosterPrimaries:mocks.readPrimary}));

import { DELETE } from "@/app/api/people/[id]/squad-memberships/[squadMemberId]/route";
import { NextRequest } from "next/server";

function makeContext(personId: string, squadMemberId: string) {
  return { params: Promise.resolve({ id: personId, squadMemberId }) };
}

function makeAuthorizedAccess() {
  return {
    ok: true, status: 200, error: null,
    session: { user: { id: "user-admin", effectiveUserId: null, email: "a@t.com", activeTenantId: "t1" }, expires: "2099" },
  };
}

const PERSON = {
  id: "person-09",
  firstName: "Klaus",
  lastName: "Bauer",
  displayName: null,
};

const SQUAD_MEMBER = {
  id: "sm-1",
  personId: "person-09",
  teamSeasonId: "ts-1",
  status: "ACTIVE",
  updatedAt: new Date("2026-12-20T00:00:00.000Z"),
  shirtNumber: null,
  positionLabel: null,
  isCaptain: false,
  isViceCaptain: false,
  teamSeason: {
    id: "ts-1",
    team: { id: "t-f2", name: "Junioren F2" },
    season: { id: "s-1", name: "2026/27", key: "2026-27" },
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.tx.mockImplementation(async (run, _options, db) => run(db));
  mocks.freshPermissions.mockResolvedValue(new Map([["user-admin",{active:true,tenant:["people.manage"]}]]));
  mocks.supportsPrimary.mockResolvedValue(false);
  mocks.readPrimary.mockResolvedValue([]);
});

describe("DELETE /api/people/[id]/squad-memberships/[squadMemberId]", () => {
  it("returns 403 when not authorized", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden." });
    const req = new NextRequest("http://localhost/api/people/p/squad-memberships/sm", { method: "DELETE" });
    const res = await DELETE(req, makeContext("p", "sm"));
    expect(res.status).toBe(403);
  });

  it("returns 403 when no active tenant", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValueOnce({ ok: false, status: 403, error: "No tenant." });
    const req = new NextRequest("http://localhost/api/people/p/squad-memberships/sm", { method: "DELETE" });
    const res = await DELETE(req, makeContext("p", "sm"));
    expect(res.status).toBe(403);
  });

  it("returns 404 when person not in tenant (tenant isolation)", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValueOnce({ ok: true, tenantId: "t1" });
    mocks.personFindFirst.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost/api/people/other/squad-memberships/sm", { method: "DELETE" });
    const res = await DELETE(req, makeContext("other", "sm"));
    expect(res.status).toBe(404);
    expect(mocks.playerSquadMemberDelete).not.toHaveBeenCalled();
  });

  it("returns 404 when squad member does not belong to person", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValueOnce({ ok: true, tenantId: "t1" });
    mocks.personFindFirst.mockResolvedValueOnce(PERSON);
    mocks.playerSquadMemberFindFirst.mockResolvedValueOnce(null);

    const req = new NextRequest("http://localhost/api/people/person-09/squad-memberships/sm-other", { method: "DELETE" });
    const res = await DELETE(req, makeContext("person-09", "sm-other"));
    expect(res.status).toBe(404);
    expect(mocks.playerSquadMemberDelete).not.toHaveBeenCalled();
  });

  it("returns 200 and deletes squad member on success", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValueOnce({ ok: true, tenantId: "t1" });
    mocks.personFindFirst.mockResolvedValueOnce(PERSON);
    mocks.playerSquadMemberFindFirst.mockResolvedValueOnce(SQUAD_MEMBER);
    mocks.playerSquadMemberDelete.mockResolvedValueOnce({});
    mocks.auditCreate.mockResolvedValueOnce(undefined);

    const req = new NextRequest("http://localhost/api/people/person-09/squad-memberships/sm-1", { method: "DELETE" });
    const res = await DELETE(req, makeContext("person-09", "sm-1"));
    expect(res.status).toBe(200);
    expect(mocks.playerSquadMemberDelete).toHaveBeenCalledWith({ where: {
      id: "sm-1", personId: "person-09", person: {tenantId:"t1"}, teamSeason: {team:{tenantId:"t1"}},
      updatedAt: SQUAD_MEMBER.updatedAt,
    } });
    expect(mocks.tx).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"},expect.any(Object));
    expect(mocks.personDelete).not.toHaveBeenCalled();
  });

  it("never deletes Person record", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValueOnce({ ok: true, tenantId: "t1" });
    mocks.personFindFirst.mockResolvedValueOnce(PERSON);
    mocks.playerSquadMemberFindFirst.mockResolvedValueOnce(SQUAD_MEMBER);
    mocks.playerSquadMemberDelete.mockResolvedValueOnce({});
    mocks.auditCreate.mockResolvedValueOnce(undefined);

    const req = new NextRequest("http://localhost/api/people/person-09/squad-memberships/sm-1", { method: "DELETE" });
    await DELETE(req, makeContext("person-09", "sm-1"));
    expect(mocks.personDelete).not.toHaveBeenCalled();
  });

  it("logs removal action with person and team metadata", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValueOnce({ ok: true, tenantId: "t1" });
    mocks.personFindFirst.mockResolvedValueOnce(PERSON);
    mocks.playerSquadMemberFindFirst.mockResolvedValueOnce(SQUAD_MEMBER);
    mocks.playerSquadMemberDelete.mockResolvedValueOnce({});
    mocks.auditCreate.mockResolvedValueOnce(undefined);

    const req = new NextRequest("http://localhost/api/people/person-09/squad-memberships/sm-1", { method: "DELETE" });
    await DELETE(req, makeContext("person-09", "sm-1"));

    expect(mocks.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({data:expect.objectContaining({
        tenantId:"t1",actorUserId:"user-admin",
        entityType: "PlayerSquadMember",
        entityId: "sm-1",
        action: "squad_membership_removed_from_person_workspace",
        metadataJson: expect.objectContaining({ personId: "person-09",outcome:"SUCCESS" }),
      })}),
    );
  });
});

describe("Current permission, revision and primary review",()=>{
  function setup() {
    mocks.requireApiPermission.mockResolvedValue(makeAuthorizedAccess());
    mocks.requireApiActiveTenantId.mockResolvedValue({ok:true,tenantId:"t1"});
    mocks.personFindFirst.mockResolvedValue(PERSON);
    mocks.playerSquadMemberFindFirst.mockResolvedValue(SQUAD_MEMBER);
  }
  function remove(version?:string) {
    const req=new NextRequest("http://localhost/api/test"+(version?"?version="+encodeURIComponent(version):""),{method:"DELETE"});
    return DELETE(req,makeContext("person-09","sm-1"));
  }
  it("denies stale permission at transaction time",async()=>{
    setup();
    mocks.freshPermissions.mockResolvedValue(new Map([["user-admin",{active:true,tenant:[]}]]));
    expect((await remove()).status).toBe(403);
    expect(mocks.playerSquadMemberDelete).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });
  it("rejects a stale displayed roster revision",async()=>{
    setup();
    expect((await remove("2020-01-01T00:00:00.000Z")).status).toBe(409);
    expect(mocks.playerSquadMemberDelete).not.toHaveBeenCalled();
  });
  it("returns conflict if the exact version changes before removal",async()=>{
    setup();
    mocks.playerSquadMemberDelete.mockRejectedValue({code:"P2025"});
    expect((await remove(SQUAD_MEMBER.updatedAt.toISOString())).status).toBe(409);
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });
  it("keeps primary team and points to the reviewed roster lifecycle",async()=>{
    setup();
    mocks.supportsPrimary.mockResolvedValue(true);
    mocks.readPrimary.mockResolvedValue([{teamSeasonId:"ts-1"}]);
    const response=await remove(SQUAD_MEMBER.updatedAt.toISOString());
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("mit Vorschau beenden oder wechseln");
    expect(mocks.readPrimary).toHaveBeenCalledWith(expect.any(Object),{tenantId:"t1",seasonId:"s-1"},["person-09"]);
    expect(mocks.playerSquadMemberDelete).not.toHaveBeenCalled();
  });
  it("permits existing non-primary relation removal with schema installed",async()=>{
    setup();
    mocks.supportsPrimary.mockResolvedValue(true);
    mocks.readPrimary.mockResolvedValue([{teamSeasonId:"different-team"}]);
    expect((await remove(SQUAD_MEMBER.updatedAt.toISOString())).status).toBe(200);
    expect(mocks.playerSquadMemberDelete).toHaveBeenCalledOnce();
  });
});
