import {describe,it,expect} from "vitest";
import {weeklyReportBindingMatches,weeklyReportDue} from "../weekly-report-plan";
const week=7*86400000,now=Date.UTC(2026,11,22);
const snapshot={weekly:true,onboarding:false,lastReport:new Date(now-week)};
describe("weekly consent report binding",()=>{
 it("requires an enabled option and a valid due date",()=>{
  expect(weeklyReportDue(snapshot,now)).toBe(true);
  expect(weeklyReportDue(snapshot,now-1)).toBe(false);
  expect(weeklyReportDue({...snapshot,weekly:false},now)).toBe(false);
  expect(weeklyReportDue({...snapshot,weekly:false,onboarding:true,lastReport:null},now)).toBe(true);
  expect(weeklyReportDue({...snapshot,lastReport:new Date(now+1)},now)).toBe(false);
  expect(weeklyReportDue({...snapshot,lastReport:new Date(NaN)},now)).toBe(false);
  expect(weeklyReportDue(snapshot,NaN)).toBe(false);
 });
 it("holds changed settings and an already completed or replaced report marker",()=>{
  expect(weeklyReportBindingMatches(snapshot,{...snapshot,lastReport:new Date(now-week)},now)).toBe(true);
  expect(weeklyReportBindingMatches(snapshot,{...snapshot,weekly:false},now)).toBe(false);
  expect(weeklyReportBindingMatches(snapshot,{...snapshot,onboarding:true},now)).toBe(false);
  expect(weeklyReportBindingMatches(snapshot,{...snapshot,lastReport:new Date(now)},now)).toBe(false);
  expect(weeklyReportBindingMatches(snapshot,{...snapshot,lastReport:new Date(now-week-1)},now)).toBe(false);
  expect(weeklyReportBindingMatches(snapshot,{...snapshot,lastReport:null},now)).toBe(false);
  expect(weeklyReportBindingMatches(snapshot,snapshot,now-1)).toBe(false);
 });
});
