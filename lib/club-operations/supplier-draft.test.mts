import {describe,it,expect} from "vitest";
import {buildSupplierDraft,demandLines,type Choice} from "./supplier-draft";
import type {Inventory} from "./inventory";
const item:Inventory={title:"Ball",category:"",location:"",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:"s1",minimum:2,target:4},{teamSeasonId:"s2",minimum:2,target:5},{teamSeasonId:"inactive",minimum:1,target:10}]};
const seasons=[{id:"s1",teamId:"t1",team:"Team A",season:"2026"},{id:"s2",teamId:"t2",team:"Team B",season:"2026"}];
const suppliers=[{id:"supplier",name:"Supplier",version:2},{id:"second",name:"Second",version:1}];
const rows=[{id:"ball",revision:3,body:item}];
const lines=demandLines(rows,seasons);
const choice=(season="s1",quantity=3):Choice=>({article:"ball",revision:3,teamSeasonId:season,quantity,supplierId:"supplier",supplierVersion:2});
describe("supplier planning draft",()=>{
  it("counts free stock once across active team-season gaps and excludes inactive, sample and archived stock",()=>{
    expect(lines.map(x=>[x.teamSeasonId,x.shortage,x.free,x.net])).toEqual([["s1",4,2,7],["s2",5,2,7]]);
    expect(demandLines([{...rows[0],body:{...item,archived:true}},{...rows[0],body:{...item,sample:true}}],seasons)).toEqual([]);
    expect(demandLines([{...rows[0],body:{...item,stock:{total:9,repair:0,loans:{}}}}],seasons)).toEqual([]);
  });
  it("groups supplier quantities, retains internal provenance and excludes private notes and teams from supplier products",()=>{
    const groups=buildSupplierDraft(lines,suppliers,[choice(),choice("s2",4)]);
    expect(groups).toHaveLength(1);expect(groups[0].products).toEqual([{title:"Ball",quantity:7}]);
    expect(groups[0].lines.map(l=>l.teamSeasonId)).toEqual(["s1","s2"]);expect(JSON.stringify(groups)).not.toContain("Private note");
  });
  it("rejects duplicate, stale, foreign, overstock, conflicting supplier, invalid quantities",()=>{
    const invalid:Choice[][]=[[choice(),choice()],[{...choice(),revision:2}],[{...choice(),supplierVersion:1}],[{...choice(),supplierId:"foreign"}],[choice("foreign")],[choice("s1",4),choice("s2",5)],[choice("s1",5)],[choice("s1",0)],[choice("s1",1.2)],[choice(),{...choice("s2"),supplierId:"second",supplierVersion:1}]];
    for(const input of invalid)expect(()=>buildSupplierDraft(lines,suppliers,input)).toThrow();
  });
});
