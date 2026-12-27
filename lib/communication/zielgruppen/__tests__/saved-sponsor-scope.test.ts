import { beforeEach, expect, test, vi } from "vitest";
const db = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { targetGroup: db } }));
import { restrictedSavedAudienceIds, savedRuleContainsRestrictedAudience } from "../saved-sponsor-scope";
import { resolvedPublicationPurposeBlock } from "../../preferences/resolved-publication-purpose";
import { assertTenantOwnedTargetGroupIds } from "../../club/club-audience-spec";
const spec = (...ids: string[]) => ({ composition: "UNION", components: [{ savedTargetGroupIds: ids }] });
const doc = (audience: unknown) => ({ schemaVersion: 2, audience, resolverClause: null });
const group = (id: string, ruleJson: unknown, status = "ACTIVE") => ({ id, status, ruleJson });
const rows = [
  group("ordinary", doc({ composition:"UNION", components:[{ structural:{wholeOrganisation:true} }] })),
  group("legacy", { type: "teamIds", value: ["fictional"] }),
  group("empty", null),
  group("sponsor", doc({ composition:"UNION", components:[{ sponsor:{allActiveSponsors:true} }] })),
  group("domain", doc({ composition:"UNION", components:[{ domainAudience:{sourceKey:"sponsoring.active",candidateId:"synthetic"} }] })),
  group("nested", doc(spec("ordinary","sponsor"))),
  group("safe-parent", doc(spec("legacy","ordinary","empty"))),
  group("cycle", doc(spec("cycle"))),
  group("missing", doc(spec("foreign"))),
  group("archived", null, "ARCHIVED"),
];
beforeEach(() => {
  vi.resetAllMocks();
  db.findMany.mockImplementation(async ({where}) => {
    expect(where.tenantId).toBe("fiction");
    return rows.filter(r => where.id.in.includes(r.id));
  });
});
test("one graph batch distinguishes safe and restricted roots, rejects unknown, archived and cycles", async () => {
  const roots=rows.map(r=>r.id);
  expect([...(await restrictedSavedAudienceIds("fiction",roots))].sort()).toEqual(["sponsor","domain","nested","cycle","missing","archived"].sort());
  expect(db.findMany).toHaveBeenCalledTimes(2);
});
test("all publication and ownership boundaries refuse nested sponsor groups without resolving people", async () => {
  expect(await resolvedPublicationPurposeBlock("fiction",{},spec("nested"))).toMatchObject({code:"SAVED_AUDIENCE_RESTRICTED"});
  expect(await resolvedPublicationPurposeBlock("fiction",{},spec("safe-parent"))).toBeNull();
  expect(await resolvedPublicationPurposeBlock("fiction",{},undefined)).toBeNull();
  await expect(assertTenantOwnedTargetGroupIds({tenantId:"fiction",targetGroupIds:["nested"]})).rejects.toThrow("Zielgruppe prüfen");
  await expect(assertTenantOwnedTargetGroupIds({tenantId:"fiction",targetGroupIds:["safe-parent"]})).resolves.toBeUndefined();
});
test("a malformed rule or unsupported nested domain is not silently converted to a broad audience", () => {
  for(const rule of [doc({components:"bad"}),doc({components:[null]}),doc({components:[{savedTargetGroupIds:[null]}]}),doc({components:[{domainAudience:{sourceKey:"other",candidateId:"fiction"}}]})]){
    expect(savedRuleContainsRestrictedAudience(rule)).toBe(true);
  }
});
test("the graph limit rejects over-budget inputs before any database query",async()=>{
  const ids=Array.from({length:513},(_,i)=>"g"+i);
  expect((await restrictedSavedAudienceIds("fiction",ids)).size).toBe(513);
  expect(db.findMany).not.toHaveBeenCalled();
});

test("ordinary archived groups stay readable for provenance but blocked for new dispatch",async()=>{
  expect(await restrictedSavedAudienceIds("fiction",["archived"])).toEqual(new Set(["archived"]));
  expect(await restrictedSavedAudienceIds("fiction",["archived"],{allowInactive:true})).toEqual(new Set());
});
