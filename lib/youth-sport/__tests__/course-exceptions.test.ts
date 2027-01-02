import { expect, it } from "vitest";
import { courseExceptions } from "../course-exceptions";

const scope = {tenantId:"club",teamSeasonId:"ts",trainingSeriesId:"course"};
const session = {
  ...scope, sessionId:"lesson",effectiveDay:"2027-01-06",
  expectedPersonIds:["a","b","c","d"],
  attendance:["a","b","guest"].map((personId,i)=>({
    ...scope,trainingSessionId:"lesson",personId,status:i===1?"OPEN" as const:"ABSENT" as const,note:"PRIVATE",
  })),
  leaderPersonId:"leader",
  credential:{tenantId:"club",personId:"leader",issueDay:"2026-04-01",expiryDay:"2027-01-30",storageKey:"PRIVATE"},
};
const review=(change:Partial<Parameters<typeof courseExceptions>[1][number]>={})=>
  courseExceptions(scope,[{...session,...change}],"2027-01-30");

it("counts open and missing attendance without counting guests or exporting private notes",()=>{
  expect(review()).toEqual([
    {sessionId:"lesson",day:"2027-01-06",gap:"ATTENDANCE_MISSING",count:3},
    {sessionId:"lesson",day:"2027-01-06",gap:"CREDENTIAL_EXPIRING",count:1},
  ]);
  expect(review({expectedPersonIds:null,leaderPersonId:null,credential:null}).map(r=>r.gap))
    .toEqual(["ROSTER_UNKNOWN","LEADER_MISSING"]);
});
it("separates expired, incomplete and expiring records from future credentials",()=>{
  const gap=(expiryDay:string|null,issueDay:string|null="2026-04-01")=>review({
    expectedPersonIds:["a"],credential:{...session.credential,expiryDay,issueDay},
  }).map(row=>row.gap);
  expect(gap("2027-01-05")).toEqual(["CREDENTIAL_EXPIRED"]);
  expect(gap("2027-01-06")).toEqual(["CREDENTIAL_EXPIRING"]);
  expect(gap("2027-01-31")).toEqual([]);
  expect(gap("2027-02-28","2027-01-09")).toEqual(["CREDENTIAL_REVIEW"]);
  expect(gap(null)).toEqual(["CREDENTIAL_REVIEW"]);
  expect(()=>gap("2027-02-29")).toThrow();
});
it("rejects foreign or ambiguous course, session, attendance and credential evidence",()=>{
  for (const change of [{tenantId:"other"},{trainingSeriesId:"other"},{teamSeasonId:"other"},
    {credential:{...session.credential,personId:"other"}},{credential:{...session.credential,tenantId:"other"}},
    {attendance:[{...session.attendance[0],trainingSessionId:"other"}]},
    {attendance:[...session.attendance,session.attendance[0]]}]) expect(()=>review(change)).toThrow();
  expect(()=>courseExceptions(scope,[session,session],"2027-01-30")).toThrow();
  expect(()=>courseExceptions(scope,[],"2027-01-30")).toThrow();
});
