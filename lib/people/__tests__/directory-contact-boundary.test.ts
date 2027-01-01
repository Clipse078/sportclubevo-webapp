import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPersonDirectoryRows } from "../queries";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { person: { findMany } } }));

const row = {
  id:"fixture-person", displayName:"Fixture Member", firstName:"Fixture", lastName:"Member",
  email:"private@example.invalid", imageUrl:null, isActive:true,
  isPlayer:true, isTrainer:false, isFunctionary:false, isReferee:false,
  customFunctions:[], userId:null, footballJson:null, personMemberships:[],
  trainerTeamMembers:[], playerSquadMembers:[], staffAssignments:[], personAssignments:[],
};

describe("person directory contact projection", () => {
  beforeEach(() => {
    findMany.mockReset();
    // Deliberately return an email even when the DB selection excludes it.
    // The server projection must also remove it defensively.
    findMany.mockResolvedValue([row]);
  });
  it("omits contact selection and serialization by default and for an explicit denial", async () => {
    for (const result of [
      await getPersonDirectoryRows("fixture-tenant","2027-01-01"),
      await getPersonDirectoryRows("fixture-tenant","2027-01-01",false),
    ]) {
      expect(result[0].email).toBeNull();
      expect(JSON.stringify(result)).not.toContain(row.email);
      expect(result[0].name).toBe("Fixture Member");
      expect(result[0].club?.player).toBe(true);
    }
    for (const [query] of findMany.mock.calls) {
      expect(query.where).toEqual({tenantId:"fixture-tenant"});
      expect(query.select.email).toBe(false);
      expect(query.orderBy).toEqual([{lastName:"asc"},{firstName:"asc"},{id:"asc"}]);
    }
  });
  it("preserves contact search data only with the explicit contact grant", async () => {
    const result = await getPersonDirectoryRows("fixture-tenant","2027-01-01",true);
    expect(result[0].email).toBe(row.email);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where:{tenantId:"fixture-tenant"},select:expect.objectContaining({email:true}),
    }));
  });
  it("uses its exact tenant predicate on every request; no shared contact cache", async () => {
    await getPersonDirectoryRows("fixture-a","2027-01-01",true);
    findMany.mockResolvedValueOnce([]);
    const result = await getPersonDirectoryRows("fixture-b","2027-01-01",false);
    expect(result).toEqual([]);
    expect(findMany.mock.calls.map(([query])=>[query.where.tenantId,query.select.email])).toEqual([
      ["fixture-a",true],["fixture-b",false],
    ]);
  });
  it("retains row IDs without serializing contact fields in a larger synthetic directory", async () => {
    const fixture=Array.from({length:1600},(_,i)=>({...row,id:`fixture-${i}`,email:`private-${i}@example.invalid`}));
    findMany.mockResolvedValue(fixture);
    const allowed=await getPersonDirectoryRows("fixture-a","2027-01-01",true);
    const denied=await getPersonDirectoryRows("fixture-a","2027-01-01",false);
    expect(denied.map(r=>r.id)).toEqual(allowed.map(r=>r.id));
    expect(denied).toHaveLength(1600);
    expect(denied.every(r=>r.email===null)).toBe(true);
    expect(JSON.stringify(denied)).not.toContain("@example.invalid");
    expect(findMany).toHaveBeenCalledTimes(2);
  });
});
