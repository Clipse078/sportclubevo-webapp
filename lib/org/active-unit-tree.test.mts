import { expect,test } from "vitest";
import {activeRootedOrgUnits,rootedOrgUnits,activeRootedOrgUnitWhere} from "./active-unit-tree";
import {projectStructure,validSelection} from "./website-projection";

const make=(id:string,parentId:string|null,status="ACTIVE",archivedAt:Date|null=null)=>({id,parentId,name:id,status,archivedAt});
const units=[
  make("leaf","branch"),make("branch","root"),make("root",null),make("second-root",null),
  make("fourth","leaf"),make("orphan","foreign"),make("orphan-child","orphan"),
  make("cycle-a","cycle-b"),make("cycle-b","cycle-a"),
  make("inactive",null,"INACTIVE"),make("inactive-child","inactive"),
  make("archived",null,"ACTIVE",new Date(0)),make("archived-child","archived"),
];
test("rooted active paths never promote corrupt or inactive ancestry to roots",()=>{
  expect(activeRootedOrgUnits(units).map(u=>u.id)).toEqual(["leaf","branch","root","second-root"]);
  expect(activeRootedOrgUnits(units.slice().reverse()).map(u=>u.id).sort()).toEqual(["branch","leaf","root","second-root"]);
  expect(rootedOrgUnits([])).toEqual([]);
  const where=activeRootedOrgUnitWhere("club");
  expect(where).toMatchObject({tenantId:"club",status:"ACTIVE",archivedAt:null,
    OR:[{parentId:null},{parent:{tenantId:"club",status:"ACTIVE",archivedAt:null,
      OR:[{parentId:null},{parent:{tenantId:"club",status:"ACTIVE",archivedAt:null,parentId:null}}]}}]});
});
test("website preview cannot approve teams in a missing, cyclic or unsupported path",()=>{
  const source=units.filter(u=>u.status==="ACTIVE"&&!u.archivedAt);
  for(const id of ["fourth","orphan","cycle-a","inactive-child","archived-child"]){
    const team={id:"team",displayName:"Fixture team",websiteVisible:true,orgUnits:[{orgUnitId:id,isPrimary:true,displayOrder:0}]};
    const choice={units:[id],teams:["team"]};
    expect(validSelection(choice,source,[team])).toBe(false);
    expect(projectStructure(source,[team],choice).assignments.size).toBe(0);
  }
});
