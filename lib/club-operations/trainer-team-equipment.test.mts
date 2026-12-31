import {describe,it,expect} from "vitest";
import {projectTrainerTeamEquipment,type TrainerEquipmentSource} from "./trainer-team-equipment";
const row={id:"ball",body:{title:"Ball",variant:"Gr. 4",category:"Training",archived:false,stock:{total:20,repair:0,loans:{"team:one":9,"team:other":4,"person:secret":1}},lots:[
 {holder:"team:one",quantity:2,due:"2030-06-30",custody:{id:"a",teamSeasonId:"current",personId:"private-a"}},
 {holder:"team:one",quantity:1,due:"2030-06-30",custody:{id:"b",teamSeasonId:"current",personId:"private-b"}},
 {holder:"team:one",quantity:1,due:"",custody:{id:"c",teamSeasonId:"current",personId:"private-c"}},
 {holder:"team:one",quantity:3,due:"2030-06-30",custody:{id:"d",teamSeasonId:"past",personId:"private-d"}},
 {holder:"team:one",quantity:2,due:""},
 {holder:"team:other",quantity:4,due:"2030-07-01",custody:{id:"e",teamSeasonId:"current",personId:"private-e"}},
 {holder:"person:secret",quantity:1,due:"2030-06-30"}
 ]}} satisfies TrainerEquipmentSource;
describe("trainer team-season equipment projection",()=>{
 it("groups only exact team and season custody by due date, disclosing no personal identifiers",()=>{
  const result=projectTrainerTeamEquipment([row],"one","current");
  expect(result).toEqual({ok:true,items:[{id:"ball",title:"Ball · Gr. 4",category:"Training",quantity:4,dueGroups:[{date:"2030-06-30",quantity:3},{date:null,quantity:1}]}]});
  expect(JSON.stringify(result)).not.toMatch(/private-|person:|other|past|stock|loans/);
  expect(projectTrainerTeamEquipment([row],"one","missing")).toEqual({ok:true,items:[]});
 });
 it("refuses inconsistent relevant ledger rows, invalid dates or duplicate articles",()=>{
  expect(projectTrainerTeamEquipment([{...row,body:{...row.body,stock:{...row.body.stock,loans:{"team:one":1}}}}],"one","current")).toEqual({ok:false,reason:"invalid"});
  const wrong={...row,body:{...row.body,lots:row.body.lots.map((l,i)=>i===0?{...l,due:"2030-02-30"}:l)}};
  expect(projectTrainerTeamEquipment([wrong],"one","current")).toEqual({ok:false,reason:"invalid"});
  expect(projectTrainerTeamEquipment([row,row],"one","current")).toEqual({ok:false,reason:"invalid"});
 });
 it("fails closed for impossible archived outstanding custody and excludes samples",()=>{
  expect(projectTrainerTeamEquipment([{...row,body:{...row.body,archived:true}}],"one","current")).toEqual({ok:false,reason:"invalid"});
  expect(projectTrainerTeamEquipment([{...row,body:{...row.body,sample:true}}],"one","current")).toEqual({ok:true,items:[]});
 });
});
