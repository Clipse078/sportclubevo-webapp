import { describe,expect,it } from "vitest";
import { requiresFamilyInvoiceSplit } from "../family-offer-groups";
import type { Contact } from "../model";
import type { Tariff } from "../pricing";
import { previewFamilyOfferContributions,partitionFamilyOfferPreview,type FamilyOfferPreviewInput,type FamilyOfferPreviewPolicy } from "../household-offer-preview";

const person=(key:string,group:string,age:number|null=8):Contact=>({
  key:"member:"+key,name:"Fixture "+key,street:"",houseNumber:"",postalCode:"",city:"",countryCode:"CH",
  email:"private@example.invalid",age,groupLabels:[group],categories:["ACTIVE_MEMBER"],
});
const tariff=(name:string,group:string,amountMinor:number,kind:Tariff["kind"]="Grundbeitrag"):Tariff=>({
  name,group,amountMinor,kind,cycle:"Saison",category:"ACTIVE_MEMBER",discount:0,min:null,max:null,team:"",
});
const people=[person("one","A"),person("two","B"),person("three","C")];
const rules=[tariff("A","A",40000),tariff("B","B",35000),tariff("C","C",25000),tariff("Material","C",3000,"Zusatz")];
const input:FamilyOfferPreviewInput={season:"2026/2027",members:people.map((p,i)=>({key:p.key,tariff:["A","B","C"][i],role:"discount"}))};
const policy:FamilyOfferPreviewPolicy={season:input.season,revision:"test-policy-v1",steps:[
  {id:"sibling",alternatives:[
    {id:"percent",kind:"ranked",tiers:[{fromRank:2,kind:"percent",percent:20},{fromRank:3,kind:"percent",percent:40}]},
    {id:"fixed",kind:"ranked",tiers:[{fromRank:2,kind:"fixed",amountMinor:6000}]}
  ]},
  {id:"cap",alternatives:[{id:"max",kind:"cap",amountMinor:80000}]},
]};
const build=()=>previewFamilyOfferContributions(input,people,rules,policy);

describe("CW01: canonical finance quotation adapter (no issuance)",()=>{
  it("combines the best alternative and a dues cap, but keeps additions at full price",()=>{
    const p=build();
    expect([p.duesMinor,p.excludedMinor,p.grossMinor,p.savingsMinor,p.totalMinor]).toEqual([100000,3000,103000,20000,83000]);
    expect(p.applied.map(a=>[a.selectedOfferId,a.amountMinor])).toEqual([["percent",17000],["max",3000]]);
    expect(p.applied[0].alternatives).toEqual([{offerId:"percent",amountMinor:17000},{offerId:"fixed",amountMinor:12000}]);
    const child=p.rows.find(r=>r.key==="member:three")!;
    expect(child.excluded).toEqual([{tariff:"Material",amountMinor:3000}]);
    expect(child.totalMinor-child.remainingDuesMinor).toBe(3000);
    expect(JSON.stringify(p)).not.toContain("private@example.invalid");
    expect(p.policyRevision).toBe("test-policy-v1");
  });
  it("groups once-calculated prices into one consolidated or independently scoped split proposals",()=>{
    const p=build(),all=p.rows.map(r=>r.key);
    const combined=partitionFamilyOfferPreview(p,[{key:"single",memberKeys:all}]);
    expect(combined).toHaveLength(1);
    expect(combined[0]).toMatchObject({amountMinor:83000,positiveLineCount:3,blocked:false});
    const split=partitionFamilyOfferPreview(p,[{key:"draft-A",memberKeys:[all[0]]},{key:"draft-B",memberKeys:all.slice(1)}]);
    expect(split.reduce((sum,b)=>sum+b.amountMinor,0)).toBe(83000);
    expect(split[0].items.map(r=>r.key)).toEqual([all[0]]);
    expect(split[1].items.map(r=>r.key)).toEqual(all.slice(1));
    expect(split[0]).not.toHaveProperty("applied");
    expect(JSON.stringify(split[0])).not.toContain("Fixture two");
    expect(JSON.stringify(split[0])).not.toContain("Fixture three");
  });
  it("fails closed on missing, repeated, or unrelated grouping and on stale tariff or mismatched policy season",()=>{
    const p=build();
    for(const groups of [
      [{key:"g",memberKeys:["member:one"]}],
      [{key:"g",memberKeys:["member:one","member:two","member:three","member:unrelated"]}],
      [{key:"g",memberKeys:["member:one","member:one","member:two","member:three"]}],
      [{key:"g",memberKeys:["member:one"]},{key:"g",memberKeys:["member:two","member:three"]}]
    ])expect(()=>partitionFamilyOfferPreview(p,groups)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,people.slice(1),rules,policy)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,[...people,people[0]],rules,policy)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,people,rules.slice(1),policy)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,people,rules,{...policy,season:"other"})).toThrow();
    expect(()=>previewFamilyOfferContributions(input,people,rules,{...policy,revision:""})).toThrow();
  });
  it("rejects foreign eligibility, unknown age for restricted tariffs, ambiguous cycles and ungranted credit offers",()=>{
    const incorrect={...input,members:input.members.map((m,i)=>i===0?{...m,tariff:"B"}:m)};
    expect(()=>previewFamilyOfferContributions(incorrect,people,rules,policy)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,[{...people[0],age:null},...people.slice(1)],[{...rules[0],min:5},...rules.slice(1)],policy)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,people,[...rules.slice(0,3),{...rules[3],cycle:"Monat"}],policy)).toThrow();
    expect(()=>previewFamilyOfferContributions(input,people,rules,{...policy,steps:[{id:"credit",alternatives:[{id:"c",kind:"credit",grantId:"unverified",amountMinor:1000,memberKeys:[people[0].key]}]}]})).toThrow();
  });
  it("requires the minimum number of groups without changing the proposed member allocation", () => {
    const needsSplit = (batches: number[][]) => {
      const amounts = batches.flat();
      const members = amounts.map((_, i) => person("p" + i, "T" + i));
      const prices = amounts.map((value, i) => tariff("T" + i, "T" + i, value));
      const quote = previewFamilyOfferContributions({ ...input,
        members: members.map((row, i) => ({ key: row.key, tariff: "T" + i, role: "normal" })),
      }, members, prices, { ...policy, steps: [] });
      let next = 0;
      const groups = partitionFamilyOfferPreview(quote, batches.map((batch, index) => ({
        key: String(index), memberKeys: batch.map(() => members[next++].key),
      })));
      const original = JSON.stringify(groups);
      const required = requiresFamilyInvoiceSplit(groups);
      expect(JSON.stringify(groups)).toBe(original);
      return required;
    };
    expect(needsSplit([[50_000_000], [49_999_999]])).toBe(false);
    expect(needsSplit([[50_000_000], [50_000_000]])).toBe(true);
    expect(needsSplit([[50_000_000], [50_000_000], [50_000_000]])).toBe(true);
    expect(needsSplit([[100,100,100,100], [100,100,100], [100,100,100]])).toBe(false);
    expect(needsSplit([[100,100,100,100,100], [100,100,100,100,100]])).toBe(true);
  });

  it("keeps an explicit exempt member at zero, and does not issue or silently split oversized groups",()=>{
    const six=Array.from({length:6},(_,i)=>person("p"+i,"A"));
    const p=previewFamilyOfferContributions({...input,members:six.map(x=>({key:x.key,tariff:"A",role:"normal"}))},six,rules,{...policy,steps:[]});
    expect(partitionFamilyOfferPreview(p,[{key:"g",memberKeys:six.map(x=>x.key)}])[0]).toMatchObject({positiveLineCount:6,blocked:true});
    const zero=person("zero","Z");
    const exempt=previewFamilyOfferContributions({...input,members:[...input.members,{key:zero.key,tariff:"Ehren",role:"count"}]},[...people,zero],[...rules,tariff("Ehren","Z",0,"Befreit")],policy);
    const row=exempt.rows.find(x=>x.key===zero.key);
    expect(row).toMatchObject({rank:4,totalMinor:0,role:"count"});
    expect(partitionFamilyOfferPreview(exempt,[{key:"all",memberKeys:exempt.rows.map(r=>r.key)}])[0].positiveLineCount).toBe(3);
  });
  it("honours an explicit zero dues cap without waiving non-eligible additions or normal contributions",()=>{
    const mixed={...input,members:input.members.map((m,i)=>i===0?{...m,role:"normal" as const}:m)};
    const capped=previewFamilyOfferContributions(mixed,people,rules,{...policy,steps:[{id:"cap",alternatives:[{id:"zero",kind:"cap",amountMinor:0}]}]});
    expect(capped.totalMinor).toBe(43000);
    expect(capped.rows.find(r=>r.key==="member:three")?.totalMinor).toBe(3000);
    expect(capped.rows.find(r=>r.key==="member:one")?.totalMinor).toBe(40000);
    const costly=[tariff("A","A",60000000)];
    const pair=[person("p1","A"),person("p2","A")];
    const expensive=previewFamilyOfferContributions({...input,members:pair.map(p=>({key:p.key,tariff:"A",role:"normal"}))},pair,costly,{...policy,steps:[]});
    expect(partitionFamilyOfferPreview(expensive,[{key:"same",memberKeys:pair.map(p=>p.key)}])[0]).toMatchObject({amountMinor:120000000,positiveLineCount:2,blocked:true});
  });
  it("keeps rank and amounts independent of selected member or group ordering",()=>{
    const a=build(),b=previewFamilyOfferContributions({...input,members:[...input.members].reverse()},[...people].reverse(),[...rules].reverse(),policy);
    expect(b).toEqual(a);
    expect(partitionFamilyOfferPreview(a,[{key:"same",memberKeys:a.rows.map(r=>r.key).reverse()}]))
      .toEqual(partitionFamilyOfferPreview(b,[{key:"same",memberKeys:b.rows.map(r=>r.key)}]));
  });
});

it("conserves the household total across every three-way arrangement including empty slots",()=>{
  const p=build();
  for(let i=0;i<27;i++){
    const groups=[0,1,2].map(n=>({key:String(n+1),memberKeys:p.rows
      .filter((_,index)=>Math.floor(i/3**index)%3===n).map(row=>row.key)})).filter(g=>g.memberKeys.length);
    const result=partitionFamilyOfferPreview(p,groups);
    expect(result.reduce((sum,bill)=>sum+bill.amountMinor,0)).toBe(83000);
    expect(result.flatMap(bill=>bill.items).map(item=>item.key).sort()).toEqual(p.rows.map(row=>row.key).sort());
  }
  const all=[{key:"all",memberKeys:p.rows.map(row=>row.key)}];
  expect(()=>partitionFamilyOfferPreview({...p,totalMinor:p.totalMinor+1},all)).toThrow();
  expect(()=>partitionFamilyOfferPreview({...p,rows:[...p.rows,p.rows[0]]},all)).toThrow();
});
