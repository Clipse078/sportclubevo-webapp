import {it,expect,vi} from "vitest";
import {listClubcornerImportHistory} from "../import-history";
it("projects only hold counts from the tenant-scoped audit summary",async()=>{
 const findMany=vi.fn(async()=>[{id:"run",createdAt:new Date("2026-12-15T12:00:00Z"),createdCount:1,matchedCount:0,summaryJson:{version:1,people:1,memberships:0,guardianPeople:0,guardianLinks:0,players:0,staff:0,functions:0,contactSnapshots:0,contactFields:0,sourceReview:{version:1,heldPeople:[{personId:"private-source-id",reasons:["missing-contact"]}],heldPlayers:[{passNumber:"private-pass",reason:"unmatched"}]}}}]);
 const result=await listClubcornerImportHistory({clubcornerImportRun:{findMany}} as unknown as Parameters<typeof listClubcornerImportHistory>[0],"tenant");
 expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"tenant"}),take:21}));
 expect(result.entries[0].heldCounts).toEqual({people:1,players:1});
 expect(JSON.stringify(result)).not.toMatch(/private-source-id|private-pass|missing-contact/);
});
