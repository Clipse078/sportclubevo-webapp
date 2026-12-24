import {describe,it,expect} from "vitest";
import {ONBOARDING_PREPARATION_LIMIT,ONBOARDING_REVIEW_LIMIT,onboardingReviewWindow,onboardingReadyRows} from "../dispatch-plan";

const hour=3_600_000,since=Date.UTC(2026,11,22);
const ids=(count:number)=>Array.from({length:count},(_,i)=>"member-"+String(i).padStart(4,"0"));

describe("bounded onboarding review rotation",()=>{
 it("does not let unchanged held contacts monopolize later eligible candidates",()=>{
  const pool=ids(80),held=new Set(pool.slice(0,25));
  const candidates=(elapsedHours:number)=>onboardingReviewWindow(pool,since+elapsedHours*hour,since);
  const review=(window:string[])=>window.map(id=>({id,state:held.has(id)?"HELD":"READY"}));
  expect(onboardingReadyRows(review(candidates(0)))).toEqual([]);
  expect(onboardingReadyRows(review(candidates(1))).map(r=>r.id)).toEqual(pool.slice(25,35));
  expect(candidates(1)).toHaveLength(ONBOARDING_REVIEW_LIMIT);
 });
 it("covers a fixed 724-person pool in a bounded rotation without duplicating anyone per window",()=>{
  const pool=ids(724),seen=new Set<string>();
  for(let i=0;i<Math.ceil(pool.length/ONBOARDING_REVIEW_LIMIT);i++){
   const window=onboardingReviewWindow(pool,since+i*hour,since);
   expect(window).toHaveLength(ONBOARDING_REVIEW_LIMIT);
   expect(new Set(window).size).toBe(window.length);
   window.forEach(id=>seen.add(id));
  }
  expect(seen.size).toBe(pool.length);
 });
 it("keeps small and empty pools intact, wraps, and fails closed on invalid clocks",()=>{
  const small=ids(9),pool=ids(26);
  expect(onboardingReviewWindow(small,since+hour,since)).toEqual(small);
  expect(onboardingReviewWindow([],since,since)).toEqual([]);
  expect(onboardingReviewWindow(pool,since+hour,since)).toEqual([pool[25],...pool.slice(0,24)]);
  expect(onboardingReviewWindow(pool,NaN,since)).toEqual([]);
  expect(onboardingReviewWindow(pool,since-1,since)).toEqual([]);
 });
 it("never prepares held, pending or uncertain contacts and keeps the existing ten-member cap",()=>{
  const rows=ids(25).map((id,i)=>({id,state:i%4===0?"HELD":i%4===1?"PENDING":"READY"}));
  const selected=onboardingReadyRows(rows);
  expect(selected).toHaveLength(ONBOARDING_PREPARATION_LIMIT);
  expect(selected.every(r=>r.state==="READY")).toBe(true);
  expect(onboardingReadyRows([{state:"UNCERTAIN"},{state:"HELD"}])).toEqual([]);
 });
});
