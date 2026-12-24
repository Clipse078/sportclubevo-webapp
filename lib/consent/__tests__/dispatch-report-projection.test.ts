import {describe,it,expect} from "vitest";
import type {DispatchData} from "../dispatch-report";
import {hasDispatchDetails} from "../dispatch-report-projection";

const empty:DispatchData={mail:"NEW",failure:false,reason:null,version:null,currentVersion:"template",answer:null,renewal:false,memberships:[],events:[]};
describe("initial consent payload",()=>{
 it("omits only an untouched NEW report, even with an active template",()=>{
  expect(hasDispatchDetails(empty)).toBe(false);
  expect(hasDispatchDetails({...empty,currentVersion:null})).toBe(false);
 });
 it("retains every state or detail needed for dispatch and audit review",()=>{
  for(const detail of [
   {...empty,mail:"SENT" as const},{...empty,mail:"CHECK" as const},
   {...empty,mail:"PENDING" as const},{...empty,mail:"ANSWERED" as const},
   {...empty,failure:true},{...empty,reason:"BLOCKED"},{...empty,version:"old"},
   {...empty,answer:"GRANTED" as const},{...empty,renewal:true},
   {...empty,memberships:[{name:"Team",id:"team",season:"2026",seasonId:"season",current:true}]},
   {...empty,events:[{at:"2026-12-22",kind:"Einladung",value:"CANCELLED",version:"old",key:null}]}
  ])expect(hasDispatchDetails(detail)).toBe(true);
 });
 it("preserves all 746 synthetic IDs and mail states while reducing JSON bytes",()=>{
  const full=Array.from({length:746},(_,i)=>({id:"synthetic-"+i,mail:empty.mail,report:empty}));
  const compact=full.map(p=>({...p,report:hasDispatchDetails(p.report)?p.report:undefined}));
  expect(compact.map(({id,mail})=>({id,mail}))).toEqual(full.map(({id,mail})=>({id,mail})));
  expect(JSON.stringify(compact).length).toBeLessThan(JSON.stringify(full).length/3);
 });
});
