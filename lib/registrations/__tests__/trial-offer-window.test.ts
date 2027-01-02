import { describe, it, expect } from "vitest";
import { checkTrialChoice, prepareTrialWindow } from "../trial-offer-window";

const day = (n: number, hour = 16) => new Date(Date.UTC(2027, 0, n, hour));
const session = (id: string, date: number) => ({
  id, tenantId:"club", teamSeasonId:"team", timezone:"Europe/Zurich", status:"SCHEDULED" as const,
  date:day(date,0), overrideDate:null, startAt:day(date), endAt:day(date,17), overrideStartAt:null, overrideEndAt:null, updatedAt:day(1),
});
const base: Parameters<typeof prepareTrialWindow>[0] = {
  tenantId:"club", teamSeasonId:"team", expiresAt:day(10),
  entry:{ id:"queue", registrationId:"intake", tenantId:"club", personId:null, scopeType:"TEAM_SEASON",
    teamSeasonId:"team", status:"WAITING", updatedAt:day(1) },
  intake:{ id:"intake", tenantId:"club", personId:null, type:"PROBETRAINING", status:"WAITING", updatedAt:day(1) },
  sessions:[session("b",20),session("a",13)],
};
const offered = { ...base, entry:{...base.entry, status:"OFFERED" as const, updatedAt:day(3)} };
const stored = {terms:prepareTrialWindow(base,day(2)).terms, offeredEntryVersion:+day(3), consumedAt:null};
describe("CW03 trial window",()=>{
  it("uses the same queue record without creating or exposing a person",()=>{
    expect(checkTrialChoice({...offered,sessions:[...base.sessions].reverse()},day(5),stored,"b"))
      .toEqual({entryId:"queue",sessionId:"b",entryVersion:+day(3)});
  });
  it("uses effective rescheduled times and rejects two options on one local day",()=>{
    const moved={...session("b",20),overrideDate:day(13,0),overrideStartAt:day(12,23),overrideEndAt:day(13,1)};
    expect(()=>prepareTrialWindow({...base,sessions:[moved,session("a",13)]},day(3))).toThrow();
    expect(prepareTrialWindow({...base,sessions:[moved,session("a",14)]},day(3)).options[0].start).toBe(+day(12,23));
  });
  it("withholds a choice when only the published calendar key drifts",()=>{
    const inconsistent={...session("b",20),date:day(21,0)};
    expect(()=>checkTrialChoice({...offered,sessions:[session("a",13),inconsistent]},day(5),stored,"a")).toThrow();
  });
  it("rejects stale or reused choices, expiry at the exact deadline and unoffered dates",()=>{
    for(const old of [{...stored,consumedAt:day(4)},{...stored,offeredEntryVersion:+day(1)}])
      expect(()=>checkTrialChoice(offered,day(5),old,"a")).toThrow();
    expect(()=>checkTrialChoice(offered,day(10),stored,"a")).toThrow();
    expect(()=>checkTrialChoice(offered,day(5),stored,"other")).toThrow();
    expect(()=>checkTrialChoice({...offered,sessions:[session("a",13),session("b",21)]},day(5),stored,"a")).toThrow();
  });
  it("rejects another tenant, another team, closed entries and mismatched intake identities",()=>{
    for(const entry of [{...base.entry,tenantId:"other"},{...base.entry,teamSeasonId:"other"},
      {...base.entry,status:"PLACED" as const},{...base.entry,personId:"other"},{...base.entry,registrationId:"other"}])
      expect(()=>prepareTrialWindow({...base,entry},day(2))).toThrow();
  });
  it("rejects duplicates, cancellations and partial overrides",()=>{
    for(const option of [{...session("b",20),status:"CANCELLED" as const},session("a",20),
      {...session("b",20),overrideStartAt:day(18)}, {...session("b",20),tenantId:"other"},
      {...session("b",20),teamSeasonId:"other"},session("b",10)])
      expect(()=>prepareTrialWindow({...base,sessions:[session("a",13),option]},day(2))).toThrow();
  });
});
