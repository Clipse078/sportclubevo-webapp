// Synthetic relation-integrity fixture. No hosted database or real profiles.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { accessDatabase } from "./access-memory.mjs";
import { getPersonAssignments, getPersonMemberships, getPersonDirectoryRows, getPersonsForDirectory } from "../../lib/people/queries";
import { PATCH, DELETE } from "../../app/api/people/[id]/assignments/[assignmentId]/route";
import { GET } from "../../app/api/people/[id]/assignments/route";

const club = "fictional-club", other = "fictional-other";
const fixture = vi.hoisted(() => ({ db: null, audit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: async () => ({ ok: true, session: { user: { id: "fictional-actor" } } }),
}));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({
  requireApiAnyPermission: async () => ({ ok: true, session: { user: { id: "fictional-actor" } } }),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  requireApiActiveTenantId: async () => ({ ok: true, tenantId: "fictional-club" }),
}));
vi.mock("@/lib/audit/log-action", () => ({ logAction: fixture.audit }));

let memory, db;
const person = "fictional-person";
const foreignPerson = "fictional-foreign-person";
beforeAll(async () => {
  memory = await accessDatabase();
  db = fixture.db = memory.db;
  await db.tenant.createMany({data:[club,other].map(id=>({id,key:id,name:"Testverein"}))});
  await db.person.createMany({data:[
    {id:person,tenantId:club,firstName:"Test",lastName:"Eigener"},
    {id:foreignPerson,tenantId:other,firstName:"Test",lastName:"Fremder"},
  ]});
  const units = [{id:"unit-local",tenantId:club},{id:"unit-foreign",tenantId:other},{id:"unit-global",tenantId:null}];
  await db.orgUnit.createMany({data:units.map(x=>({...x,key:x.id,name:x.id}))});
  const teams = [{id:"team-local",tenantId:club},{id:"team-foreign",tenantId:other},{id:"team-global",tenantId:null}];
  await db.team.createMany({data:teams.map(x=>({...x,slug:x.id,name:x.id,category:"JUNIOREN"}))});
  const assignment = (id, fields = {}) => ({id,tenantId:club,personId:person,orgUnitId:"unit-local",functionKey:"SPIELER",...fields});
  await db.personAssignment.createMany({data:[
    assignment("good-local"),
    assignment("good-team",{teamId:"team-local"}),
    assignment("legacy-global",{orgUnitId:"unit-global",teamId:"team-global"}),
    assignment("wrong-unit",{orgUnitId:"unit-foreign"}),
    assignment("wrong-team",{teamId:"team-foreign"}),
    assignment("wrong-row",{tenantId:other}),
    assignment("wrong-person",{personId:foreignPerson}),
  ]});
  await db.personMembership.createMany({data:[
    {id:"membership-local",tenantId:club,personId:person,startsAt:new Date("2026-01-01")},
    {id:"membership-foreign-row",tenantId:other,personId:person,startsAt:new Date("2026-01-01")},
    {id:"membership-foreign-person",tenantId:club,personId:foreignPerson,startsAt:new Date("2026-01-01")},
  ]});
});
afterAll(async()=>memory?.close());

const expected = ["good-local","good-team","legacy-global"].sort();
const ids = rows => rows.map(x=>x.id).sort();

test("detail, API, directory and filters exclude malformed joins without reclassifying legacy globals",async()=>{
  expect(ids(await getPersonAssignments(person,club))).toEqual(expected);
  expect(await getPersonAssignments(person,other)).toEqual([]);
  expect(await getPersonAssignments(foreignPerson,club)).toEqual([]);
  const rows = await getPersonDirectoryRows(club);
  expect(rows).toHaveLength(1);
  expect(ids(rows[0].assignments)).toEqual(expected);
  const filtered = await getPersonsForDirectory(club,{teamId:"team-foreign"});
  expect(filtered).toHaveLength(0);
  const response=await GET(new NextRequest("https://example.invalid/api/people/test/assignments"),{params:Promise.resolve({id:person})});
  expect(response.status).toBe(200);
  expect(ids((await response.json()).assignments)).toEqual(expected);
});

test("membership history requires both row and person's tenant; missing tenant fails closed",async()=>{
  expect(ids(await getPersonMemberships(person,club))).toEqual(["membership-local"]);
  expect(await getPersonMemberships(person,other)).toEqual([]);
  expect(await getPersonMemberships(foreignPerson,club)).toEqual([]);
  await expect(getPersonAssignments(person,"")).rejects.toThrow("Tenant required");
  await expect(getPersonMemberships(person,"")).rejects.toThrow("Tenant required");
});

test("malformed relations cannot be updated or removed by a tenant manager",async()=>{
  for(const [id,pid] of [["wrong-unit",person],["wrong-team",person],["wrong-row",person],["wrong-person",foreignPerson]]){
    const context = {params:Promise.resolve({id:pid,assignmentId:id})};
    const change = new NextRequest("https://example.invalid/api/test",{
      method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({functionKey:"TRAINER"}),
    });
    expect((await PATCH(change,context)).status).toBe(404);
    expect((await DELETE(new NextRequest("https://example.invalid/api/test",{method:"DELETE"}),context)).status).toBe(404);
  }
  expect(await db.personAssignment.count()).toBe(7);
  expect(fixture.audit).not.toHaveBeenCalled();
});
