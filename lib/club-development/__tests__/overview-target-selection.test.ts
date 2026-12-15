import {expect,it} from "vitest";
import { selectOverviewTargets } from "../overview-target-selection";
const visible=Array.from({length:1000},(_,n)=>({id:String(n),createdAt:new Date(n)}));
it("bounds progress calculations after department filtering",()=>{
 const ids=new Set(["15","22","12","11"]);
 expect(selectOverviewTargets(visible,{ids,limit:3}).map(t=>t.id)).toEqual(["22","15","12"]);
 expect(selectOverviewTargets(visible,{ids:new Set(),limit:3})).toEqual([]);
 expect(selectOverviewTargets(visible,{ids:null,limit:3}).map(t=>t.id)).toEqual(["999","998","997"]);
 expect(selectOverviewTargets(visible)).toBe(visible);
});
it("keeps stable ordering without changing the full list",()=>{
 const ties=[{id:"b",createdAt:new Date(0)},{id:"a",createdAt:new Date(0)}];
 expect(selectOverviewTargets(ties,{ids:null,limit:1})[0].id).toBe("a");
 expect(ties[0].id).toBe("b");
});
