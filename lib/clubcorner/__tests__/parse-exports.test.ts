import { describe, it, expect } from "vitest";
import { memberHeaders, playerHeaders, parseClubcornerMembers, parseClubcornerPlayers } from "../parse-exports";

function fixture(headers:string[], values:Record<number,string>) {
  const row=headers.map((_,i)=>values[i]??"");
  return new TextEncoder().encode(headers.join(";")+"\n"+row.map(v=>'"'+v.replaceAll('"','""')+'"').join(";"));
}
describe("Clubcorner exports",()=>{
  it("preserves independent player, trainer, staff and functionary assignments",()=>{
    const [m]=parseClubcornerMembers(fixture(memberHeaders,{0:"Müller",2:"Test",4:"123",24:"01.01.2000",25:"x",27:"A",30:"x",31:"Sekretariat",33:"x",34:"B",42:"x",43:"Assistenz",44:"C",47:"x",48:"Passiv-Mitglied",13:"guardian@example.invalid",14:"other@example.invalid"}));
    expect(m).toMatchObject({personId:"123",lastName:"Müller",birthDate:"01.01.2000",player:{active:true,team:"A"},trainer:{active:true,team:"B"},staff:{active:true,team:"C",function:"Assistenz"},functionary:{active:true,function:"Sekretariat"},membership:{active:true,type:"Passiv-Mitglied"}});
    expect(m.guardians.map(g=>g.email)).toEqual(["guardian@example.invalid","other@example.invalid"]);
  });
  it("preserves team ID but excludes AHV",()=>{
    const [p]=parseClubcornerPlayers(fixture(playerHeaders,{24:"123",26:"synthetic-secret",39:"456",40:"F2a"}));
    expect(p).toMatchObject({passNumber:"123",teamId:"456",team:"F2a"});
    expect(JSON.stringify(p)).not.toContain("synthetic-secret");
  });
  it("rejects unexpected headers and invalid flags",()=>{
    expect(()=>parseClubcornerMembers(fixture(playerHeaders,{}))).toThrow();
    expect(()=>parseClubcornerMembers(fixture(memberHeaders,{4:"123",25:"unknown"}))).toThrow();
  });
  it("rejects duplicate person IDs",()=>{
    const csv=new TextDecoder().decode(fixture(memberHeaders,{4:"123"}));
    expect(()=>parseClubcornerMembers(new TextEncoder().encode(csv+"\n"+csv.split("\n")[1]))).toThrow(/duplicate/);
  });
  it("decodes Windows-1252",()=>{
    const csv=new TextDecoder().decode(fixture(memberHeaders,{0:"Müller",4:"123"}));
    expect(parseClubcornerMembers(Uint8Array.from(csv,c=>c.charCodeAt(0)))[0].lastName).toBe("Müller");
  });
});


describe("Clubcorner private contact preservation",()=>{
 it("keeps address and telephone columns at the correct member offset",()=>{
  const [m]=parseClubcornerMembers(fixture(memberHeaders,{4:"001",5:"Example Street 10",6:"Unit B",7:"0412",8:"Example City",9:"BL",10:"CH",15:"0610000000",16:"0610000001",17:"0610000002",18:"0790000000",19:"Synthetic Parent"}));
  expect(m.address).toEqual({street:"Example Street 10",additional:"Unit B",postalCode:"0412",city:"Example City",canton:"BL",country:"CH"});
  expect(m.phones).toEqual({private:"0610000000",businessSwitchboard:"0610000001",businessDirect:"0610000002",mobile:"0790000000",mobileOwner:"Synthetic Parent"});
 });
 it("preserves the second guardian slot when the first is absent",()=>{
  const [m]=parseClubcornerMembers(fixture(memberHeaders,{4:"001",14:"second@example.invalid",22:"0790000001",23:"Synthetic Guardian"}));
  expect(m.guardians).toEqual([{sourceSlot:2,email:"second@example.invalid",phone:"0790000001",name:"Synthetic Guardian"}]);
 });
 it("keeps player contact offsets independent of PersonID",()=>{
  const [p]=parseClubcornerPlayers(fixture(playerHeaders,{24:"00042",4:"Example Street",6:"0412",17:"0790000000",12:"first@example.invalid",13:"second@example.invalid"}));
  expect(p.address.street).toBe("Example Street");expect(p.address.postalCode).toBe("0412");expect(p.phones.mobile).toBe("0790000000");
  expect(p.guardians.map(g=>g.sourceSlot)).toEqual([1,2]);
 });
});
