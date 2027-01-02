import { expect, it } from "vitest";
import { planHomeMatchAttention as planAt } from "../attention-plan";

const plan = (board: Parameters<typeof planAt>[0], links: Parameters<typeof planAt>[1]) =>
  planAt(board, links, new Date("2027-01-07T12:00:00Z"));
const scope={tenantId:"a",teamSeasonId:"current"};
const fixture={eventId:"match",scheduledDate:"2027-01-09T12:00:00.000Z",kickoff:"2027-01-09T12:00:00.000Z",
  pitch:"MISSING",coaching:"MISSING",regularSquad:null,minimumSquad:"UNKNOWN",referee:"UNKNOWN",kit:"UNKNOWN",travel:"UNKNOWN"} as const;
const board={...scope,timeZone:"Europe/Zurich",coverage:"HOME_TEAM_SEASON_ONLY" as const,truncated:false,matches:[fixture]};
const linked=plan(board,[]).map(({eventId,issue},i)=>({...scope,eventId,issue,open:true,taskId:"task-"+i}));

it("plans one source per missing assignment and no duplicate on replay",()=>{
  expect(plan(board,[]).map(x=>[x.action,x.issue,x.proposedDueAt])).toEqual([
    ["CREATE","pitch-allocation","2027-01-08T12:00:00.000Z"],
    ["CREATE","trainer-assignment","2027-01-08T12:00:00.000Z"],
  ]);
  expect(plan(board,linked)).toEqual([]);
});
it("closes only proven assignments, reopens the same link on regression",()=>{
  const assigned={...board,matches:[{...fixture,pitch:"ALLOCATED" as const,coaching:"ASSIGNED_UNCONFIRMED" as const}]};
  expect(plan(assigned,linked).map(x=>x.action)).toEqual(["CLOSE","CLOSE"]);
  const closed=linked.map(x=>({...x,open:false}));
  expect(plan(assigned,closed)).toEqual([]);
  expect(plan(board,closed).map(x=>[x.action,x.taskId])).toEqual([["REOPEN","task-0"],["REOPEN","task-1"]]);
});
it("holds unknown, changed, redacted and omitted sources",()=>{
  expect(plan({...board,matches:[],truncated:true},linked)).toEqual([]);
  expect(plan({...board,matches:[{...fixture,kickoff:null}]},[])).toEqual([]);
  expect(plan({...board,matches:[{...fixture,pitch:"REVIEW",coaching:"UNKNOWN"}]},linked)).toEqual([]);
});
it("rejects foreign scope, duplicate source links and shared task identities",()=>{
  for (const extra of [{...linked[0],tenantId:"b"},{...linked[0],teamSeasonId:"past"},
    {...linked[0],taskId:"another"},{...linked[1],taskId:linked[0].taskId}])
    expect(()=>plan(board,[linked[0],extra])).toThrow();
});

it("rejects duplicate matches and colliding normalized attention identities",()=>{
  expect(()=>plan({...board,matches:[{...fixture,eventId:"match-a"}]},[
    {...linked[0],eventId:"match:a"},
  ])).toThrow("Spielzuordnung");
  for(const eventId of ["match:a","match-a"]){
    expect(()=>plan({...board,matches:[{...fixture,eventId:"match:a"},{...fixture,eventId}]},[])).toThrow("Spielzuordnung");
  }
});

it("never creates or reopens an assignment at kickoff, but can close on new evidence",()=>{
  const kickoff=new Date(fixture.kickoff);
  const closed=linked.map(link=>({...link,open:false}));
  expect(planAt(board,[],new Date(+kickoff-1))).toHaveLength(2);
  expect(planAt(board,[],kickoff)).toEqual([]);
  expect(planAt(board,closed,new Date(+kickoff+1))).toEqual([]);
  const updated={...board,matches:[{...fixture,pitch:"ALLOCATED" as const}]};
  expect(planAt(updated,linked,kickoff).map(x=>[x.issue,x.action])).toEqual([["pitch-allocation","CLOSE"]]);
  expect(()=>planAt(board,[],new Date(NaN))).toThrow();
});

it("proposes an earlier or later deadline once on the same open task, preserving staff edits",()=>{
  const dueAt=new Date("2027-01-08T12:00:00Z");
  const managed=linked.map(link=>({...link,dueAt,lastPlannedDueAt:dueAt}));
  for(const hours of [-8,26]){
    const kickoff=new Date(Date.parse(fixture.kickoff)+hours*3600000).toISOString();
    const next={...board,matches:[{...fixture,kickoff,scheduledDate:kickoff}]};
    const updated=new Date(+dueAt+hours*3600000);
    const changes=plan(next,managed);
    expect(changes.map(change=>[change.action,change.taskId,change.proposedDueAt])).toEqual([
      ["RESCHEDULE","task-0",updated.toISOString()],["RESCHEDULE","task-1",updated.toISOString()],
    ]);
    expect(changes.map(c=>c.attentionId)).toEqual(plan(board,[]).map(c=>c.attentionId));
    expect(changes[0]).toMatchObject({expectedDueAt:dueAt.toISOString()});
    expect(plan(next,managed.map(link=>({...link,dueAt:updated,lastPlannedDueAt:updated})))).toEqual([]);
    for(const custom of [null,new Date(+dueAt+1),new Date(NaN)]) {
      expect(plan(next,managed.map(link=>({...link,dueAt:custom})))).toEqual([]);
    }
    expect(plan(next,linked)).toEqual([]);
    expect(planAt(next,managed,new Date(kickoff))).toEqual([]);
    expect(plan({...next,matches:[{...fixture,kickoff:null}]},managed)).toEqual([]);
    expect(plan({...next,matches:[{...fixture,kickoff,pitch:"REVIEW",coaching:"UNKNOWN"}]},managed)).toEqual([]);
  }
});
