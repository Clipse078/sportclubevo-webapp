import {test,expect} from "vitest";
import {projectStructure,validSelection,sameStructure} from "./website-projection";

const units=[{id:"a",name:"Verein",parentId:null,description:"privat"},{id:"b",name:"Aktive",parentId:"a"}];
const team={id:"one",displayName:"Team 1",websiteVisible:true,orgUnits:[
  {orgUnitId:"a",isPrimary:false,displayOrder:1},{orgUnitId:"b",isPrimary:true,displayOrder:2}]};
const select={units:["a","b"],teams:["one"]};
test("public projection is opt-in and primary only",()=>{
  expect(projectStructure(units,[team],{units:[],teams:[]}).roots).toEqual([]);
  const result=projectStructure(units,[team],select);
  expect(result.roots).toEqual([{label:"Verein",teams:[],children:[{label:"Aktive",teams:["Team 1"],children:[]}]}]);
  expect(result.assignments.get("one")?.secondary).toEqual(["a"]);
  expect(sameStructure(result.roots,JSON.parse(JSON.stringify(result.roots)))).toBe(true);
  expect(sameStructure(result.roots,projectStructure(units,[{...team,displayName:"Neu"}],select).roots)).toBe(false);
});
test("conflicts, private teams, missing parents, cycles and unknown references fail closed",()=>{
  const hidden={...team,websiteVisible:false};
  expect(validSelection(select,units,[hidden])).toBe(false);
  expect(projectStructure(units,[hidden],select).blocked).toContain("Team 1");
  for(const flag of [true,false]){
    const broken={...team,orgUnits:team.orgUnits.map(l=>({...l,isPrimary:flag}))};
    expect(projectStructure(units,[broken],select).conflicts).toHaveLength(1);
  }
  expect(projectStructure(units,[team],{...select,units:["b"]}).roots).toHaveLength(0);
  expect(projectStructure([{...units[0],parentId:"b"},units[1]],[team],select).roots).toHaveLength(0);
  expect(validSelection({...select,teams:["other"]},units,[team])).toBe(false);
});
import {addLink,linkVersion} from "./season-links";
test("season change keeps prior unit as secondary and refuses stale writes",()=>{
  const version=linkVersion(team.orgUnits);
  const moved=addLink(team.orgUnits,"a",true,version);
  expect(moved.map(l=>l.isPrimary)).toEqual([true,false]);
  expect(team.orgUnits.map(l=>l.isPrimary)).toEqual([false,true]);
  expect(()=>addLink(moved,"c",false,version)).toThrow();
  const extended=addLink(moved,"c",false,linkVersion(moved));
  expect(extended.filter(l=>l.isPrimary)).toHaveLength(1);
  expect(()=>addLink(extended,"c",false,linkVersion(extended))).toThrow();
  expect(()=>addLink([],"c",false,"[]")).toThrow();
  expect(addLink([],"c",true,"[]")[0].isPrimary).toBe(true);
});
