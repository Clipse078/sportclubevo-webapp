import { expect, it } from "vitest";
import { previewPitchClosure } from "../pitch-closure-preview";

const tenantId="fixture";
const closure={ tenantId, pitchId:"A", start:100, end:200 };
const allowed=new Set(["A","B","C"]);
const row=(activityId:string,start:number,end:number,pitch="A")=>({
  activityId, tenantId, revision:"v1", groupIds:["staff",activityId],
  occupations:[{kind:"pitch" as const, resourceId:pitch,start,end},
    {kind:"room" as const, resourceId:"shared",start:start-10,end:end+10}],
});
const move=(activityId:string,pitchId="B")=>({activityId,revision:"v1",pitchId});
const run=(rows:ReturnType<typeof row>[],moves:ReturnType<typeof move>[]=[])=>
  previewPitchClosure(tenantId,closure,rows,moves,allowed);

it("preserves published bookings and finds buffered room conflicts on different replacement pitches",()=>{
  const rows=[row("u1",110,140),row("u2",150,180)];
  const original=structuredClone(rows);
  const result=run(rows,[move("u2","C"),move("u1")]);
  expect(result.affected.map(a=>a.conflicts)).toEqual([["room"],["room"]]);
  expect(result.groupIds).toEqual(["staff","u1","u2"]);
  expect(rows).toEqual(original);
});
it("compares simultaneous replacements against each other and the rest of the plan",()=>{
  const rows=[row("a",110,140),row("b",115,150)];
  expect(run(rows,[move("a"),move("b")]).affected.map(a=>a.conflicts)).toEqual([["pitch","room"],["pitch","room"]]);
  expect(run([rows[0],row("outside",110,120,"B")],[move("a")]).affected).toHaveLength(1);
  expect(run([rows[0],row("outside",110,120,"B")],[move("a")]).affected[0].conflicts).toContain("pitch");
});
it("uses half-open occupancy intervals and flags unassigned activities",()=>{
  expect(run([row("a",80,100),row("b",200,210)]).affected).toEqual([]);
  expect(run([row("a",99,101)]).affected[0].conflicts).toEqual(["pitch"]);
  expect(run([row("a",100,130)],[move("a")]).affected[0].conflicts).toEqual([]);
});
it("rejects stale, duplicate, foreign, unrelated or unauthorized choices",()=>{
  const a=row("a",100,130);
  for(const moves of [[move("a","D")],[move("a","A")],[move("a"),move("a")],[move("b")],[{...move("a"),revision:"old"}]])
    expect(()=>run([a],moves)).toThrow();
  expect(()=>run([{...a,tenantId:"different"}])).toThrow();
  expect(()=>run([a,a])).toThrow();
  expect(()=>run([row("a",130,100)])).toThrow();
});
