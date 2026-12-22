import {describe,it,expect} from "vitest";
import {pagesOf,runBatches,reminderDue} from "../dispatch-plan";
import {mailState} from "../initial-invitation-status";
import {dispatchMail} from "../dispatch-mail";

describe("Consent dispatch simulation",()=>{
 it("processes 1000 fictional recipients, checks retries, answers and reminder windows",async()=>{
  const day=86400000,now=Date.UTC(2027,0,1);
  const ids=Array.from({length:1000},(_,i)=>i);
  const deliveries=new Map<number,Parameters<typeof mailState>[0]>();
  const answers=new Set<number>();
  const fresh=()=>ids.filter(i=>mailState(deliveries.get(i)??[],answers.has(i),now)==="NEW");
  const groups:number[][]=[];
  expect(await runBatches(fresh(),async batch=>{
   groups.push(batch);
   for(const id of batch)deliveries.set(id,[{state:"PREPARED",expiresAt:new Date(now+28*day),sentAt:null,firstAttemptAt:null,providerMessageId:null}]);
   return true;
  },()=>false)).toBe(1000);
  expect(groups).toHaveLength(40);
  expect(fresh()).toEqual([]);
  const inbox=new Set<number>();
  for(const group of groups){
   answers.add(group[0]);
   for(const id of group){
    if(answers.has(id))continue;
    const row=deliveries.get(id)![0];
    row.firstAttemptAt=new Date(now);
    if(id%25===1){row.state="UNCERTAIN";continue}
    row.state="SENT";row.sentAt=new Date(now);inbox.add(id);
    if(id%2===0)answers.add(id);
   }
  }
  expect(inbox.size).toBe(920);
  expect(fresh()).toEqual([]);
  const due=(days:number,count:number)=>ids.filter(i=>mailState(deliveries.get(i)!,answers.has(i),now)==="SENT"&&reminderDue(now,now+days*day,count,[7,14],answers.has(i)));
  expect(due(6,0)).toHaveLength(0);
  expect(due(7,0)).toHaveLength(460);
  for(const id of due(7,0))answers.add(id);
  expect(due(14,1)).toHaveLength(0);
  expect(reminderDue(now,now+30*day,2,[7,14],false)).toBe(false);
 });
 it("stops at a failed review and escapes tenant copy",async()=>{
  expect(await runBatches(Array.from({length:51},(_,i)=>i),async b=>b[0]<25,()=>false)).toBe(25);
  expect(()=>pagesOf([1],26)).toThrow();
  const html=dispatchMail("Club <test>","//external.invalid","https://example.invalid",'<script><img src="https://attacker.invalid" onerror="evil()">');
  expect(html).toContain("Club &lt;test&gt;");
  expect(html).toContain("&lt;script&gt;&lt;img");
  expect(html).not.toMatch(/<script\b/i);
  expect(html).not.toContain("//external.invalid");
  const images=html.match(/<img\b[^>]*>/g);
  expect(images).toHaveLength(1);
  expect(images?.[0]).toMatch(/^<img src="https:\/\/example\.invalid\/images\/branding\/sportclubevo_logo\.png" width="116" height="22" alt="Bereitgestellt von SportClubEvo" style="display:block;border:0;max-width:100%;height:auto">$/);
  expect(images?.[0]).not.toMatch(/attacker\.invalid|onerror/i);
 });
});