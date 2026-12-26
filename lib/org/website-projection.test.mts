import {test,expect} from "vitest";
import {selectionCounts,projectStructure,validSelection,sameSelection,sameStructure} from "./website-projection";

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

import { navigationGroups,publicLabel,reviewedStructure } from "./website-projection";
test("contact data, hidden formatting and unsafe parent labels block the whole subtree",()=>{
  for(const label of ["Test＠example.invalid","Test +41 00 000 00 00","www.example.invalid","https://example.invalid","\u202eTest","   ","<b>Test</b>"]){
    expect(publicLabel(label)).toBe(false);
    const tainted=[{...units[0],name:label},units[1]];
    expect(validSelection(select,tainted,[team])).toBe(false);
    const result=projectStructure(tainted,[team],select);
    expect(result.roots).toEqual([]);
    expect(result.blocked.length).toBeGreaterThan(0);
    expect(projectStructure(units,[{...team,displayName:label}],select).roots[0].children[0].teams).toEqual([]);
  }
  for(const name of ["U15 / U17","Seniorinnen 40+","Jugend · 2026/27","1. Mannschaft","Équipe A","チーム A"])expect(publicLabel(name)).toBe(true);
});
test("menu follows primary order only and fallback survives draft, revoked, moved or renamed inputs",()=>{
  const first={...team,id:"other",displayName:"Mannschaft B",orgUnits:[{orgUnitId:"b",displayOrder:1,isPrimary:true}]};
  const selected={units:select.units,teams:["one","other"]};
  const projected=projectStructure(units.slice().reverse(),[team,first],selected);
  expect(navigationGroups(projected.roots)).toEqual([{path:["Verein","Aktive"],teams:["Mannschaft B","Team 1"]}]);
  const approved={selection:selected,snapshot:projected.roots,approved:true};
  expect(reviewedStructure(units,[team,first],approved)).toEqual(projected.roots);
  expect(reviewedStructure(units,[team,first],{...approved,approved:false})).toBeNull();
  for(const patch of [{websiteVisible:false},{displayName:"Andere"},{orgUnits:[{orgUnitId:"a",displayOrder:1,isPrimary:true}]}]){
    expect(reviewedStructure(units,[team,{...first,...patch}],approved)).toBeNull();
  }
  expect(reviewedStructure(units,[first],approved)).toBeNull();
  expect(reviewedStructure(units,[team,first])).toBeNull();
  expect(validSelection({units:["a","a"],teams:[]},units,[])).toBe(false);
});
import {changeOrder} from "./season-links";
test("season ordering only changes the current primary and detects stale or conflicting edits",()=>{
  const prev=team.orgUnits, version=linkVersion(prev);
  const next=changeOrder(prev,"b","20",version);
  expect(next.map(x=>x.displayOrder)).toEqual([1,20]);
  expect(prev.map(x=>x.displayOrder)).toEqual([1,2]);
  expect(()=>changeOrder(next,"b","21",version)).toThrow();
  expect(()=>changeOrder(prev,"a","0",version)).toThrow();
  for(const raw of [null,"","2.1","-2","1000000","2"])expect(()=>changeOrder(prev,"b",raw,version)).toThrow();
  const conflict=prev.map(l=>({...l,isPrimary:true}));
  expect(()=>changeOrder(conflict,"b","20",linkVersion(conflict))).toThrow();
});

test("selection compares actual choices irrespective of click order and rejects duplicates",()=>{
  expect(sameSelection(select,{units:["b","a"],teams:["one"]})).toBe(true);
  expect(sameSelection(select,{units:["b","b"],teams:["one"]})).toBe(false);
  expect(sameSelection(select,{units:["a","b"],teams:[]})).toBe(false);
  expect(sameSelection(select,{units:["a","one"],teams:["b"]})).toBe(false);
});

import {missingParents} from "./website-projection";
test("parent suggestions are explicit, complete, ordered and exclude secondary and sibling units",()=>{
  const all=[...units,{id:"c",name:"Andere",parentId:"a"}];
  const placed={...team,orgUnits:team.orgUnits.map(r=>r.isPrimary?r:{...r,orgUnitId:"c"})};
  const empty={units:[],teams:["one"]};
  expect(missingParents(all,[placed],empty).map(u=>u.id)).toEqual(["a","b"]);
  expect(empty.units).toEqual([]);
  expect(missingParents(all,[placed],{units:["b"],teams:["one"]}).map(u=>u.id)).toEqual(["a"]);
  expect(missingParents(all,[placed],select)).toEqual([]);
  for(const source of [all.slice(1),[{...units[0],parentId:"b"},units[1]],[{...units[0],name:"a@example.invalid"},units[1]]])
    expect(missingParents(source,[placed],empty)).toEqual([]);
  for(const patch of [{websiteVisible:false},{orgUnits:[]},{orgUnits:placed.orgUnits.map(l=>({...l,isPrimary:true}))}])
    expect(missingParents(all,[{...placed,...patch}],empty)).toEqual([]);
});

test("ambiguous website paths require a fresh distinct selection, isolated across branches",()=>{
  const other={...team,id:"two",displayName:"  TEAM   １ "};
  const both={...select,teams:["one","two"]};
  const conflict=projectStructure(units,[team,other],both);
  expect(conflict.blocked).toHaveLength(1);
  expect(conflict.duplicates[0]).toMatch(/Team · Aktive/);
  expect(reviewedStructure(units,[team,other],{selection:both,snapshot:conflict.roots,approved:true})).toBeNull();
  expect(projectStructure(units,[team,other],select).blocked).toEqual([]);
  const sibling={id:"other",name:"AKTIVE",parentId:"a"};
  expect(projectStructure([...units,sibling],[team],{...select,units:["a","b","other"]}).duplicates)
    .toEqual(["Einheit · Verein › Aktive"]);
  expect(projectStructure([...units,{...sibling,name:"VEREIN",parentId:null}],[team],{...select,units:["a","b","other"]}).duplicates)
    .toEqual(["Einheit · Verein"]);
  const moved={...other,orgUnits:[{orgUnitId:"a",isPrimary:true,displayOrder:3}]};
  expect(projectStructure(units,[team,moved],both).blocked).toEqual([]);
  expect(projectStructure(units,[team,{...other,websiteVisible:false}],both).duplicates).toEqual([]);
});

test("selection comparison counts identity changes without retaining identifiers or labels",()=>{
  const old={units:["unit-private","unit-repeat","unit-repeat"],teams:["old-team"]};
  expect(selectionCounts(old,{units:["unit-repeat","new"],teams:["new-team"]})).toEqual({
    units:{added:1,removed:1},teams:{added:1,removed:1}
  });
  expect(selectionCounts(select,{units:["b","a"],teams:["one"]})).toEqual({
    units:{added:0,removed:0},teams:{added:0,removed:0}
  });
});
