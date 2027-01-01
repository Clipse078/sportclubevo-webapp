import { describe,expect,it } from "vitest";
import { buildDirectoryWindow,initialDirectoryFilter,parseDirectoryFilter,type PersonDirectoryRow } from "../directory-window";

const role=(key:string,teamId="team-a",orgUnitId="unit-a"):PersonDirectoryRow["assignments"][number]=>({
  id:key,functionKey:key,status:"ACTIVE",team:{id:teamId,name:teamId,shortName:null},orgUnit:{id:orgUnitId,name:orgUnitId},season:{name:"Fixture season"},
});
const row=(i:number,patch:Partial<PersonDirectoryRow>={}):PersonDirectoryRow=>({
  id:"person-"+i,name:"Synthetic "+String(i).padStart(3,"0"),email:null,imageUrl:null,isActive:true,assignments:[],...patch,
});
const fixture=Array.from({length:850},(_,i)=>row(i));

describe("people directory exact filter windows",()=>{
  it("counts and filters before slicing, preserving deterministic order and late matches",()=>{
    const f={...initialDirectoryFilter(),query:"Synthetic 849",page:9};
    const result=buildDirectoryWindow(fixture,f);
    expect([result.total,result.page,result.pages,result.rows[0].id,result.statusCount]).toEqual([1,0,1,"person-849",850]);
  });
  it("exhausts a large ordered result without duplicates or missing rows",()=>{
    const first=buildDirectoryWindow(fixture,initialDirectoryFilter());
    expect(first.rows).toHaveLength(40);
    const seen=Array.from({length:first.pages},(_,i)=>buildDirectoryWindow(fixture,{...initialDirectoryFilter(),page:i}).rows).flat();
    expect(seen.map(p=>p.id)).toEqual(fixture.map(p=>p.id));
    expect(new Set(seen.map(p=>p.id)).size).toBe(850);
    expect(JSON.stringify(first).length).toBeLessThan(JSON.stringify(fixture).length/10);
  });
  it("preserves contact/name/badge searching and treats wildcard characters literally",()=>{
    const rows=[row(1,{email:"private@example.invalid",linkedChildren:["Child %_ literal"]}),row(2,{club:{account:false,player:true,external:[],functions:[],memberships:["Aktivmitglied"]}}),row(3)];
    expect(buildDirectoryWindow(rows,{...initialDirectoryFilter(),query:"%_"}).rows.map(p=>p.id)).toEqual(["person-1"]);
    expect(buildDirectoryWindow(rows,{...initialDirectoryFilter(),query:"PRIVATE@"}).rows.map(p=>p.id)).toEqual(["person-1"]);
    expect(buildDirectoryWindow(rows,{...initialDirectoryFilter(),query:"Aktivmitglied"}).rows.map(p=>p.id)).toEqual(["person-2"]);
    expect(buildDirectoryWindow(rows.map(p=>({...p,email:null,linkedChildren:undefined})),{...initialDirectoryFilter(),query:"private@"}).total).toBe(0);
  });
  it("keeps role, team, organisational unit, and status semantics independent",()=>{
    const rows=[row(1,{assignments:[role("SPIELER")]}),row(2,{trainerProfile:true,assignments:[role("CARE","team-b")]}),row(3,{isActive:false,assignments:[role("SPIELER")]}),row(4)];
    expect(buildDirectoryWindow(rows,{...initialDirectoryFilter("trainer_staff"),teamId:"team-b",orgUnitId:"unit-a"}).rows.map(p=>p.id)).toEqual(["person-2"]);
    expect(buildDirectoryWindow(rows,{...initialDirectoryFilter("spieler"),status:"inactive"}).rows.map(p=>p.id)).toEqual(["person-3"]);
    expect(buildDirectoryWindow(rows,initialDirectoryFilter("ohne_zuordnung")).rows.map(p=>p.id)).toEqual(["person-4"]);
    expect(buildDirectoryWindow(rows,initialDirectoryFilter()).assignedCount).toBe(2);
  });
  it("returns exact zero-hit and inactive counts even on an out-of-bounds page",()=>{
    const result=buildDirectoryWindow([row(1),row(2,{isActive:false})],{...initialDirectoryFilter(),query:"none",page:9});
    expect(result).toEqual({rows:[],page:0,pages:1,total:0,allCount:2,statusCount:1,assignedCount:0});
  });
  it("rejects invalid page values, role, and client filter fields",()=>{
    const base=initialDirectoryFilter();
    for(const bad of [{...base,page:-1},{...base,page:NaN},{...base,page:100001},{...base,role:"root"},{...base,query:"a\u0000"},{...base,teamId:"x".repeat(181)}]){
      expect(()=>parseDirectoryFilter(bad)).toThrow();
    }
    expect(parseDirectoryFilter({...base,tenantId:"foreign",includeContact:true})).toEqual(base);
  });
});
