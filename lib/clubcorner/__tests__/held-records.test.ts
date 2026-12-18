import {it,expect,vi} from "vitest";
import {readClubcornerHeldRecords} from "../held-records";
const value=()=>({version:1,sourcePeople:121,membersSha256:"a".repeat(64),playersSha256:"b".repeat(64),heldPeople:Array.from({length:121},(_,i)=>({personId:String(i),reasons:["missing-contact"]})),heldPlayers:[{passNumber:"unmatched",reason:"unmatched"}],unexpectedPrivateField:"must not escape"});
function setup(){const findFirst=vi.fn(async()=>({id:"run",createdAt:new Date("2026-12-15T12:00:00Z"),summaryJson:{sourceReview:value()}}));return {findFirst,db:{clubcornerImportRun:{findFirst}} as unknown as Parameters<typeof readClubcornerHeldRecords>[0]};}
it("loads one tenant/run-bound projection and paginates bounded source references without private fields",async()=>{
 const f=setup(),r=await readClubcornerHeldRecords(f.db,"tenant","run",2);expect(r.rows).toHaveLength(50);expect(r.rows[0].reference).toBe("50");expect(r.total).toBe(122);expect(r.pages).toBe(3);
 expect(f.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"tenant",id:"run"})}));expect(JSON.stringify(r)).not.toContain("must not escape");
});
it("rejects missing runs malformed manifests and out-of-bounds pages",async()=>{
 const f=setup();await expect(readClubcornerHeldRecords(f.db,"tenant","run",0)).rejects.toThrow(/Invalid/);expect(f.findFirst).not.toHaveBeenCalled();
 f.findFirst.mockResolvedValue(null);await expect(readClubcornerHeldRecords(f.db,"tenant","run")).rejects.toThrow(/unavailable/);
 const g=setup();g.findFirst.mockResolvedValue({id:"run",createdAt:new Date(),summaryJson:{sourceReview:{...value(),heldPeople:[{personId:"bad",reasons:[]}]}}});await expect(readClubcornerHeldRecords(g.db,"tenant","run")).rejects.toThrow(/unavailable/);
});
