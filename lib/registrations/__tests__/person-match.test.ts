/**
 * lib/registrations/__tests__/person-match.test.ts
 *
 * REGISTRATION-01F — Goal 2: automatic person lookup by email / phone /
 * first+last name, with a conservative confidence classification and
 * safe fallbacks (never invents a match; never crashes on malformed data).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  personFindMany: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    person: { findMany: mocks.personFindMany },
  },
}));

import {
  findPersonMatches,
  attachPersonMatchSummaries,
  normalizePhone,
} from "@/lib/registrations/person-match";

beforeEach(() => {
  vi.clearAllMocks();
});

function person(overrides: Record<string, unknown> = {}) {
  return {
    id: "person-1",
    firstName: "Lara",
    lastName: "Muster",
    displayName: null,
    email: "lara.muster@example.ch",
    phone: "+41 79 123 45 67",
    dateOfBirth: null,
    ...overrides,
  };
}

describe("normalizePhone", () => {
  it("normalizes Swiss local/international formats to the same tail", () => {
    expect(normalizePhone("+41 79 123 45 67")).toBe("791234567");
    expect(normalizePhone("079 123 45 67")).toBe("791234567");
    expect(normalizePhone("0041 79 123 45 67")).toBe("791234567");
  });

  it("returns null for empty/missing input", () => {
    expect(normalizePhone(null)).toBeNull();
    expect(normalizePhone(undefined)).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("   ")).toBeNull();
  });
});

describe("findPersonMatches", () => {
  it("returns NONE with no candidates when nothing matches", async () => {
    mocks.personFindMany.mockResolvedValueOnce([]);
    const result = await findPersonMatches("club-a", {
      email: "unknown@example.ch",
      phone: null,
      firstName: "Nobody",
      lastName: "Here",
    });
    expect(result).toEqual({ status: "NONE", candidates: [] });
  });

  it("returns CONFIRMED on an exact (case-insensitive) email match", async () => {
    mocks.personFindMany.mockResolvedValueOnce([person({ email: "LARA.MUSTER@example.ch" })]);
    const result = await findPersonMatches("club-a", {
      email: "lara.muster@example.ch",
      phone: null,
      firstName: "Someone",
      lastName: "Else",
    });
    expect(result.status).toBe("CONFIRMED");
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].reasons).toContain("EMAIL");
  });

  it("returns POSSIBLE on a name-only match (no email/phone overlap)", async () => {
    mocks.personFindMany.mockResolvedValueOnce([person({ email: "different@example.ch", phone: null })]);
    const result = await findPersonMatches("club-a", {
      email: "new-email@example.ch",
      phone: null,
      firstName: "Lara",
      lastName: "Muster",
    });
    expect(result.status).toBe("POSSIBLE");
    expect(result.candidates[0].reasons).toEqual(["NAME"]);
  });

  it("returns POSSIBLE on a phone-only match despite differing formatting", async () => {
    mocks.personFindMany.mockResolvedValueOnce([
      person({ email: "different@example.ch", firstName: "Someone", lastName: "Else", phone: "079 123 45 67" }),
    ]);
    const result = await findPersonMatches("club-a", {
      email: "new@example.ch",
      phone: "+41791234567",
      firstName: "Not",
      lastName: "Matching",
    });
    expect(result.status).toBe("POSSIBLE");
    expect(result.candidates[0].reasons).toEqual(["PHONE"]);
  });

  it("ranks EMAIL matches ahead of PHONE/NAME-only matches", async () => {
    mocks.personFindMany.mockResolvedValueOnce([
      person({ id: "name-match", email: "other@example.ch", phone: null }),
      person({ id: "email-match", firstName: "Zzz", lastName: "Zzz" }),
    ]);
    const result = await findPersonMatches("club-a", {
      email: "lara.muster@example.ch",
      phone: null,
      firstName: "Lara",
      lastName: "Muster",
    });
    expect(result.status).toBe("CONFIRMED");
    expect(result.candidates[0].id).toBe("email-match");
  });

  it("never throws on empty phone input", async () => {
    mocks.personFindMany.mockResolvedValueOnce([]);
    await expect(
      findPersonMatches("club-a", { email: "a@b.ch", phone: null, firstName: "A", lastName: "B" }),
    ).resolves.toBeDefined();
  });
});

describe("attachPersonMatchSummaries", () => {
  it("short-circuits to LINKED without querying when personId is already set", async () => {
    const regs = [
      { personId: "person-1", email: "x@y.ch", phone: null, firstName: "X", lastName: "Y" },
    ];
    const result = await attachPersonMatchSummaries("club-a", regs);
    expect(result[0].personMatch).toEqual({ status: "LINKED", candidates: [] });
    expect(mocks.personFindMany).not.toHaveBeenCalled();
  });

  it("batches a single Person query across multiple unlinked registrations", async () => {
    mocks.personFindMany.mockResolvedValueOnce([person()]);
    const regs = [
      { personId: null, email: "lara.muster@example.ch", phone: null, firstName: "Lara", lastName: "Muster" },
      { personId: null, email: "someone-else@example.ch", phone: null, firstName: "Someone", lastName: "Else" },
    ];
    const result = await attachPersonMatchSummaries("club-a", regs);
    expect(mocks.personFindMany).toHaveBeenCalledTimes(1);
    expect(result[0].personMatch.status).toBe("CONFIRMED");
    expect(result[1].personMatch.status).toBe("NONE");
  });

  it("returns NONE for every registration and skips the query when the list is empty", async () => {
    const result = await attachPersonMatchSummaries("club-a", []);
    expect(result).toEqual([]);
    expect(mocks.personFindMany).not.toHaveBeenCalled();
  });
});

describe("registration matching is club-specific", () => {
  const identity = { email: "qa@example.invalid", phone: null, firstName: "QA", lastName: "Muster" };
  it("filters both individual and bulk lookups by the caller's resolved club", async () => {
    mocks.personFindMany.mockResolvedValue([]);
    await findPersonMatches("club-a", identity);
    await attachPersonMatchSummaries("club-b", [{ ...identity, personId: null }]);
    expect(mocks.personFindMany.mock.calls.map(([query]) => query.where.tenantId))
      .toEqual(["club-a", "club-b"]);
  });

  it("never runs an unscoped identity query", async () => {
    await expect(findPersonMatches("", identity)).rejects.toThrow(/tenant/);
    await expect(attachPersonMatchSummaries("", [{ ...identity, personId: null }])).rejects.toThrow(/tenant/);
    expect(mocks.personFindMany).not.toHaveBeenCalled();
  });
});

describe("large inbox candidate lookup", () => {
  it("continues past the first 500 and ranks later matches without duplicating a person", async () => {
    const first = Array.from({ length: 500 }, (_, i) => person({
      id: "p" + String(i).padStart(4, "0"), email: "other@example.invalid", phone: null,
    }));
    mocks.personFindMany.mockResolvedValueOnce(first).mockResolvedValueOnce([person({ id: "p0500" })]);
    const identity = { firstName: "Lara", lastName: "Muster", phone: "0791234567", email: "LARA.MUSTER@example.ch" };
    const result = await attachPersonMatchSummaries("club-a", [
      { ...identity, personId: null }, { ...identity, personId: "already-linked" },
      { ...identity, firstName: "Other", lastName: "Person", email: "x@example.invalid", personId: null },
    ]);
    expect(mocks.personFindMany.mock.calls.map(([q]) => q.where.tenantId)).toEqual(["club-a", "club-a"]);
    expect(mocks.personFindMany.mock.calls[1][0].where.id).toEqual({ gt: "p0499" });
    expect(result[0].personMatch.status).toBe("CONFIRMED");
    expect(result[0].personMatch.candidates.map(candidate => candidate.id)).toEqual(["p0500", "p0000", "p0001", "p0002", "p0003"]);
    expect(result[0].personMatch.candidates[0].reasons).toEqual(["EMAIL", "PHONE", "NAME"]);
    expect(result[1].personMatch).toEqual({ status: "LINKED", candidates: [] });
    expect(result[2].personMatch.candidates[0].reasons).toEqual(["PHONE"]);
  });

  it("keeps names paired and distinguishes literal separators", async () => {
    mocks.personFindMany.mockResolvedValueOnce([person({ firstName: "A|B", lastName: "C" })]);
    const common = { personId: null, email: "qa@example.invalid", phone: null };
    const rows = await attachPersonMatchSummaries("club-a", [
      { ...common, firstName: "A|B", lastName: "C" }, { ...common, firstName: "A", lastName: "B|C" },
      { ...common, firstName: " A|B ", lastName: "D" },
    ]);
    expect(rows.map(row => row.personMatch.status)).toEqual(["POSSIBLE", "NONE", "NONE"]);
    expect(mocks.personFindMany.mock.calls[0][0].where.OR).toContainEqual({
      firstName: { equals: "a|b", mode: "insensitive" }, lastName: { in: ["c", "d"], mode: "insensitive" },
    });
  });
});

it("checks late email hits at creation and includes spaced Swiss phone candidates", async () => {
  const namesakes = Array.from({length:500}, (_, i) => person({
    id:"n" + i, email:null, phone:null,
  }));
  mocks.personFindMany.mockResolvedValueOnce(namesakes).mockResolvedValueOnce([
    person({id:"strong", phone:"+41 79 123 45 67"}),
    person({id:"other", firstName:"Other", lastName:"Person", email:null, phone:"078 123 45 67"}),
  ]);
  const result = await findPersonMatches("club-a", {
    firstName:"Lara", lastName:"Muster", email:"lara.muster@example.ch", phone:"0791234567",
  });
  expect(mocks.personFindMany.mock.calls[0][0].where.OR).toContainEqual({
    phone:{in:expect.arrayContaining(["+41 79 123 45 67","079 123 45 67","0041 79 123 45 67"])},
  });
  expect(mocks.personFindMany.mock.calls[1][0].where).toMatchObject({tenantId:"club-a",id:{gt:"n499"}});
  expect(result.candidates).toHaveLength(5);
  expect(result.candidates[0]).toMatchObject({id:"strong",reasons:["EMAIL","PHONE","NAME"]});
  expect(result.candidates.some(c=>c.id==="other")).toBe(false);
});
