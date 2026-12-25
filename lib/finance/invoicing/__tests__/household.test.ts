import {it,expect} from "vitest";
import {calculateFamily,type Household} from "../household";
const people=["A","B","C"].map(name=>({name,key:"member:"+name,email:"",street:"",houseNumber:"",postalCode:"",city:"",countryCode:"CH"}));
const rules=people.map(({name},i)=>({name,category:"" as const,amountMinor:50000-i*10000,min:null,max:null,team:"",discount:0}));
const plan:Household={season:"2026/27",guardian:"A",mode:"Kombiniert",due:"2027-01-01",from:2,percent:20,later:20,fixed:0,cap:0,members:people.map(({name,key},i)=>({key,tariff:name,role:i?"discount":"normal"}))};
it("prices mixed memberships before allocating invoices",()=>{
 for(const mode of ["Gemeinsam","Getrennt","Kombiniert"] as const){
 const result=calculateFamily({...plan,mode},people,rules);
 expect(result.net).toBe(114000);
 expect(result.invoices.map(i=>i.amount)).toEqual(mode==="Gemeinsam"?[114000]:mode==="Kombiniert"?[50000,64000]:[50000,40000,24000]);
 }
});
it("allocates the cap to the cent",()=>expect(calculateFamily({...plan,cap:90001},people,rules).net).toBe(90001));
it("rejects duplicate people, missing members and stale tariffs",()=>{
 expect(()=>calculateFamily({...plan,members:[...plan.members,plan.members[0]]},people,rules)).toThrow();
 expect(()=>calculateFamily(plan,people.slice(1),rules)).toThrow();
 expect(()=>calculateFamily(plan,people,rules.slice(1))).toThrow();
});
it("keeps a counted adult at full price and applies progressive reductions",()=>{
 const members=plan.members.map((m,i)=>i?m:{...m,role:"count" as const});
 expect(calculateFamily({...plan,members,later:30},people,rules).rows.map(r=>r.net)).toEqual([50000,32000,21000]);
});
it("uses fixed discounts instead of stacking rates",()=>{
 expect(calculateFamily({...plan,fixed:1000},people,rules).net).toBe(119000);
});
it("preserves total when recipients and ordering change",()=>{
 expect(calculateFamily({...plan,recipients:["A","G"],members:[...plan.members].reverse()},people,rules).net).toBe(114000);
});