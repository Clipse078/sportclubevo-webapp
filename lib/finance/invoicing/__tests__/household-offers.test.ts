import { it } from "vitest";
import assert from "node:assert/strict";
import {quoteHouseholdOffers,type FamilyCharge,type FamilyOfferStep} from "../household-offers";

const kids: FamilyCharge[] = [
  {key:"a",role:"discount",duesMinor:40000,excludedMinor:3000},
  {key:"b",role:"discount",duesMinor:35000,excludedMinor:0},
  {key:"c",role:"discount",duesMinor:25000,excludedMinor:0},
];
const steps: FamilyOfferStep[] = [
  {id:"siblings",alternatives:[
    {id:"progressive",kind:"ranked",tiers:[
      {fromRank:2,kind:"percent",percent:20},
      {fromRank:3,kind:"percent",percent:40},
    ]},
    {id:"fixed",kind:"ranked",tiers:[{fromRank:2,kind:"fixed",amountMinor:6000}]},
  ]},
  {id:"cap",alternatives:[{id:"season-cap",kind:"cap",amountMinor:80000}]},
  {id:"credit",alternatives:[{id:"verified-credit",kind:"credit",grantId:"grant-1",amountMinor:4000,memberKeys:["a","b","c"]}]},
];

it("chooses one sibling offer, stacks the cap and scoped credit, excludes equipment", () => {
  const q = quoteHouseholdOffers(kids,steps);
  assert.equal(q.grossMinor,103000);
  assert.equal(q.savingsMinor,24000);
  assert.equal(q.totalMinor,79000);
  assert.deepEqual(q.applied.map(s => [s.selectedOfferId,s.amountMinor]),[
    ["progressive",17000],["season-cap",3000],["verified-credit",4000],
  ]);
  assert.deepEqual(q.applied[0].alternatives,[{offerId:"progressive",amountMinor:17000},{offerId:"fixed",amountMinor:12000}]);
  assert.equal(q.rows[0].excludedMinor,3000);
  assert.equal(q.rows[0].totalMinor,39626);
  assert.equal(q.rows[1].totalMinor+q.rows[2].totalMinor,39374);
});

it("ranks only base dues, keeps counted siblings at full price for rank offers, excludes normal memberships", () => {
  const charges: FamilyCharge[] = [
    {key:"z",role:"normal",duesMinor:90000,excludedMinor:0},
    {key:"a",role:"count",duesMinor:20000,excludedMinor:0},
    {key:"b",role:"discount",duesMinor:10000,excludedMinor:70000},
  ];
  const q = quoteHouseholdOffers(charges,steps.slice(0,1));
  assert.deepEqual(q.rows.map(r=>[r.key,r.rank,r.remainingDuesMinor]),[
    ["z",null,90000],["a",1,20000],["b",2,4000],
  ]);
  assert.equal(q.rows[2].totalMinor,74000);
});

it("uses a stable tie break for equal dues and alternatives regardless of input order", () => {
  const charges = kids.map(k=>({...k,duesMinor:100}));
  const options: FamilyOfferStep[] = [{id:"same",alternatives:[
    {id:"z",kind:"ranked",tiers:[{fromRank:2,kind:"fixed",amountMinor:20}]},
    {id:"a",kind:"ranked",tiers:[{fromRank:2,kind:"percent",percent:20}]},
  ]}];
  const q = quoteHouseholdOffers(charges,options);
  assert.equal(q.applied[0].selectedOfferId,"a");
  assert.deepEqual(q.rows.map(r=>r.key),["a","b","c"]);
  assert.deepEqual(q,quoteHouseholdOffers([...charges].reverse(),[{...options[0],alternatives:[...options[0].alternatives].reverse()}]));
});

it("does not share a restricted credit, reduce non-dues or create negative totals", () => {
  const q = quoteHouseholdOffers(kids,[
    {id:"one",alternatives:[{id:"scoped",kind:"credit",grantId:"grant",amountMinor:90000,memberKeys:["b"]}]},
    {id:"two",alternatives:[{id:"whole",kind:"cap",amountMinor:0}]},
    {id:"three",alternatives:[{id:"unused",kind:"credit",grantId:"other",amountMinor:10,memberKeys:["c"]}]},
  ]);
  assert.equal(q.applied[0].amountMinor,35000);
  assert.equal(q.rows[1].reductions[0].offerId,"scoped");
  assert.equal(q.rows[0].reductions.some(r=>r.offerId==="scoped"),false);
  assert.equal(q.totalMinor,3000);
  assert.equal(q.applied[2].selectedOfferId,null);
  // A cap never subsidises an explicitly normal membership.
  const normal = kids.map((k,i)=>i===0?{...k,role:"normal" as const}:k);
  assert.equal(quoteHouseholdOffers(normal,steps.slice(1,2)).totalMinor,103000);
});

it("fails closed for invalid amounts, duplicate identities, tiers, offers or credit grants and stale member scope", () => {
  for (const value of [-1,1.5,NaN,Infinity,100000000]) {
    assert.throws(()=>quoteHouseholdOffers([{...kids[0],duesMinor:value}],[]));
    assert.throws(()=>quoteHouseholdOffers([{...kids[0],excludedMinor:value}],[]));
  }
  assert.throws(()=>quoteHouseholdOffers([kids[0],kids[0]],steps));
  assert.throws(()=>quoteHouseholdOffers(kids,[steps[0],steps[0]]));
  assert.throws(()=>quoteHouseholdOffers(kids,[steps[0],{...steps[0],id:"another"}]));
  assert.throws(()=>quoteHouseholdOffers(kids,[steps[2],{id:"repeat",alternatives:[
    {id:"another",kind:"credit",grantId:"grant-1",amountMinor:10,memberKeys:["a"]},
  ]}]));
  assert.throws(()=>quoteHouseholdOffers(kids,[{id:"stale",alternatives:[
    {id:"outside",kind:"credit",grantId:"grant",amountMinor:10,memberKeys:["outside"]},
  ]}]));
  assert.throws(()=>quoteHouseholdOffers(kids,[{id:"bad",alternatives:[
    {id:"bad",kind:"ranked",tiers:[{fromRank:2,kind:"percent",percent:101}]},
  ]}]));
  assert.throws(()=>quoteHouseholdOffers(kids,[{id:"bad",alternatives:[
    {id:"bad",kind:"ranked",tiers:[{fromRank:2,kind:"percent",percent:10},{fromRank:2,kind:"fixed",amountMinor:10}]},
  ]}]));
});


it("projects only allowed quote fields and never mutates input charges or offer policy", () => {
  const charges = kids.map(k=>({...k,privateNote:"do not return",tenantId:"fixture"}));
  const policy = structuredClone(steps);
  const input = structuredClone(charges);
  const q = quoteHouseholdOffers(charges,policy);
  assert.deepEqual(charges,input);
  assert.deepEqual(policy,steps);
  assert.ok(q.rows.every(r=>!("privateNote" in r) && !("tenantId" in r)));
});

it("conserves every cent and keeps deterministic results across 5,184 synthetic combinations", () => {
  let cases=0;
  for (const a of [0,1,2,101,40000,99999999])
  for (const b of [0,1,3,105,35000,99999999])
  for (const c of [0,1,7,99,25000,99999999])
  for (const cap of [0,3,80000,99999999])
  for (const credit of [0,1,4000])
  for (const count of [false,true]) {
    // 6*6*6*4*3*2 = 5,184 combinations.
    const charges: FamilyCharge[] = [
      {...kids[0],duesMinor:a,role:count?"count":"discount"},
      {...kids[1],duesMinor:b},
      {...kids[2],duesMinor:c},
    ];
    const rules: FamilyOfferStep[] = [
      steps[0],
      {id:"cap",alternatives:[{id:"cap",kind:"cap",amountMinor:cap}]},
      {id:"credit",alternatives:[{id:"credit",kind:"credit",grantId:"g",amountMinor:credit,memberKeys:["a","c"]}]},
    ];
    const q = quoteHouseholdOffers(charges,rules);
    assert.equal(q.totalMinor+q.savingsMinor,q.grossMinor);
    assert.equal(q.rows.reduce((s,r)=>s+r.totalMinor,0),q.totalMinor);
    assert.equal(q.applied.reduce((s,r)=>s+r.amountMinor,0),q.savingsMinor);
    for (const r of q.rows) {
      assert.ok(Number.isSafeInteger(r.totalMinor));
      assert.ok(r.remainingDuesMinor>=0 && r.remainingDuesMinor<=r.duesMinor);
      assert.equal(r.totalMinor,r.remainingDuesMinor+r.excludedMinor);
      assert.equal(r.reductions.reduce((s,d)=>s+d.amountMinor,0),r.duesMinor-r.remainingDuesMinor);
    }
    assert.deepEqual(q,quoteHouseholdOffers([...charges].reverse(),rules));
    cases++;
  }
  assert.equal(cases,5184);
});
