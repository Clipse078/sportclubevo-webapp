import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Contact } from "../model";
import type { Tariff } from "../pricing";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { reviewFamilyOffer, type FamilyOfferStaffReview } from "../household-offer-review-service";

const mocks = vi.hoisted(() => ({ fresh: vi.fn(), contacts: vi.fn() }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: mocks.fresh }));
vi.mock("../family-offer-members", () => ({ familyOfferMembers: mocks.contacts }));

const time = new Date("2027-01-01T10:00:00.000Z");
const keys = ["finance.view", "finance.admin", "people.view", "teams.view"];
const ctx: FinanceAuthContext = { tenantId: "club-a", userId: "staff-a", permissionKeys: new Set(keys) };
const person = (id: string): Contact => ({
  key: "member:"+id, name: "Fixture "+id, age: 8,
  categories: ["ACTIVE_MEMBER"], groupLabels: ["Juniors"],
  email: "private@example.invalid", street: "Private", houseNumber: "1", postalCode: "4000", city: "Basel", countryCode: "CH",
});
const rule: Tariff = { name: "Juniors", amountMinor: 40000, kind: "Grundbeitrag", cycle: "Saison",
  category: "ACTIVE_MEMBER", group: "Juniors", discount: 0, min: null, max: null, team: "" };
const review: FamilyOfferStaffReview = {
  selection: { season: "fixture-current", members: ["one","two"].map(key=>({ key:"member:"+key, tariff:"Juniors", role:"discount" })) },
  expectedTariffUpdatedAt: time.toISOString(),
  proposedPolicy: { season: "fixture-current", revision: "unsaved-v1", steps: [
    { id:"siblings", alternatives:[{id:"25pct",kind:"ranked",tiers:[{fromRank:2,kind:"percent",percent:25}]}] },
    { id:"cap", alternatives:[{id:"650",kind:"cap",amountMinor:65000}] },
  ] },
  groups: [{key:"proposal-a",memberKeys:["member:one","member:two"]}],
};
function fixture() {
  const tx = {
    clubInvoiceProfile: { findUnique: vi.fn().mockResolvedValue({updatedAt:time,tariffs:[rule]}) },
    season: { findFirst: vi.fn().mockResolvedValue({key:"fixture-current",name:"2026/27"}) },
    clubInvoice: { findFirst: vi.fn().mockResolvedValue(null) },
  };
  const transaction = vi.fn(async (run: (client: typeof tx)=>unknown) => run(tx));
  return { tx, transaction, db: { $transaction: transaction } as unknown as Parameters<typeof reviewFamilyOffer>[0] };
}
function grant(tenant: string[]=keys, denied: string[]=[], platform: string[]=[]) {
  mocks.fresh.mockResolvedValue({tenant,platform,denied:new Set(denied)});
}

describe("CW01 fresh authorized staff-only contribution rehearsal",()=>{
  beforeEach(()=> {
    vi.resetAllMocks();
    grant();
    mocks.contacts.mockResolvedValue([person("one"),person("two")]);
  });
  it("reads exact tenant tariff and live members in one snapshot and exposes only a no-issue proposal",async()=>{
    const {tx,transaction,db}=fixture();
    const result=await reviewFamilyOffer(db,ctx,"tenant-key-a",review);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"RepeatableRead"});
    expect(mocks.fresh).toHaveBeenCalledWith(tx,{tenantId:"club-a",tenantKey:"tenant-key-a",userId:"staff-a"});
    expect(tx.clubInvoiceProfile.findUnique).toHaveBeenCalledWith({where:{tenantId:"club-a"},select:{tariffs:true,updatedAt:true}});
    expect(tx.season.findFirst).toHaveBeenCalledWith({where:{key:"fixture-current",isActive:true},select:{key:true,name:true}});
    expect(tx.clubInvoice.findFirst).toHaveBeenCalledWith({
      where:expect.objectContaining({tenantId:"club-a",status:{not:"VOID"}}),select:{id:true},
    });
    expect(result.priorContributionFound).toBe(false);
    expect(mocks.contacts).toHaveBeenCalledWith(tx,expect.objectContaining({tenantId:"club-a",userId:"staff-a"}),["member:one","member:two"],"fixture-current");
    expect(result).toMatchObject({kind:"STAFF_REHEARSAL_ONLY",canIssue:false,quote:{grossMinor:80000,savingsMinor:15000,totalMinor:65000},groups:[{amountMinor:65000,blocked:false}]});
    expect(JSON.stringify(result)).not.toContain("private@example.invalid");
    expect(JSON.stringify(result)).not.toContain("Private");
  });
  it("rejects stale positive sessions, revoked membership, missing role and explicit DENY before finance data reads",async()=>{
    for (const change of [
      ()=>mocks.fresh.mockResolvedValue(null),
      ()=>grant(["finance.view","finance.admin"]),
      ()=>grant(["finance.view","people.view"]),
      ()=>grant(keys,["finance.admin"],["finance.admin"]),
      ()=>grant(keys,["people.view"],["people.view"]),
    ]){
      const {tx,db}=fixture();change();
      await expect(reviewFamilyOffer(db,ctx,"tenant-key-a",review)).rejects.toMatchObject({status:403});
      expect(tx.clubInvoiceProfile.findUnique).not.toHaveBeenCalled();
      expect(tx.season.findFirst).not.toHaveBeenCalled();
      expect(tx.clubInvoice.findFirst).not.toHaveBeenCalled();
    }
    expect(mocks.contacts).not.toHaveBeenCalled();
  });
  it("does not quote team-specific tariffs without current team visibility",async()=>{
    grant(keys,["teams.view"]);
    const {tx,db}=fixture();
    tx.clubInvoiceProfile.findUnique.mockResolvedValue({updatedAt:time,tariffs:[{...rule,team:"Fixture team"}]});
    await expect(reviewFamilyOffer(db,ctx,"tenant-key-a",review)).rejects.toMatchObject({status:403});
    expect(mocks.contacts).not.toHaveBeenCalled();
  });
  it("rejects a changed tariff revision and inactive/missing season before current member reads",async()=>{
    const {tx,db}=fixture();
    await expect(reviewFamilyOffer(db,ctx,"tenant-key-a",{...review,expectedTariffUpdatedAt:"2027-01-01T11:00:00.000Z"})).rejects.toThrow(/Tarife oder Saison/);
    tx.season.findFirst.mockResolvedValue(null);
    await expect(reviewFamilyOffer(db,ctx,"tenant-key-a",review)).rejects.toThrow(/Tarife oder Saison/);
    expect(mocks.contacts).not.toHaveBeenCalled();
  });
  it("does not accept missing, inactive or foreign selected members from the canonical scoped read",async()=>{
    const {db}=fixture();
    mocks.contacts.mockResolvedValue([person("one")]);
    await expect(reviewFamilyOffer(db,ctx,"tenant-key-a",review)).rejects.toThrow();
    expect(mocks.contacts).toHaveBeenCalledOnce();
  });
  it("rejects duplicate, oversized, foreign-prefix and non-member selection before opening a transaction",async()=>{
    const {db,transaction}=fixture(), member=review.selection.members[0];
    for(const members of [[member,member],Array.from({length:11},(_,i)=>({...member,key:"member:"+i})),[{...member,key:"party:foreign"}],[]]){
      await expect(reviewFamilyOffer(db,ctx,"tenant-key-a",{...review,selection:{...review.selection,members}})).rejects.toThrow();
    }
    expect(transaction).not.toHaveBeenCalled();
    expect(mocks.fresh).not.toHaveBeenCalled();
  });
  it("keeps one household calculation when staff rehearses split groups; no group grants payer access",async()=>{
    const {db}=fixture();
    const result=await reviewFamilyOffer(db,ctx,"tenant-key-a",{...review,groups:[{key:"a",memberKeys:["member:one"]},{key:"b",memberKeys:["member:two"]}]});
    expect(result.groups.reduce((sum,g)=>sum+g.amountMinor,0)).toBe(65000);
    expect(result.groups[0].items.map(i=>i.key)).toEqual(["member:one"]);
    expect(result.groups[1].items.map(i=>i.key)).toEqual(["member:two"]);
    expect(result.canIssue).toBe(false);
  });
});
