import {it,expect,vi} from "vitest";
import {clubcornerRequestFingerprint,recoverClubcornerCommittedImport} from "../import-recovery";
import {reviewClubcornerExecution} from "../review-execution";
const context={tenantId:"tenant",actorUserId:"actor",clubNumber:"3502",today:"2026-12-15"},digest="a".repeat(64);
const files={members:Uint8Array.of(1),players:Uint8Array.of(2),holdUnresolved:true};
const summary={version:1,requestFingerprint:clubcornerRequestFingerprint(files),people:2,memberships:2,guardianPeople:1,guardianLinks:1,players:1,staff:0,functions:0,contactSnapshots:2,contactFields:0,sourceReview:{version:1,heldPeople:[{personId:"held",reasons:["missing-contact"]}],heldPlayers:[]}};
function setup(){const findMany=vi.fn(async()=>[{reviewDigest:digest,createdCount:3,matchedCount:0,summaryJson:summary}]);return {findMany,db:{clubcornerImportRun:{findMany}} as unknown as Parameters<typeof recoverClubcornerCommittedImport>[0]};}
it("binds exact source bytes and choices without treating a read-only search as an import change",()=>{
 const fingerprint=clubcornerRequestFingerprint(files);expect(clubcornerRequestFingerprint({...files,guardianQuery:"Search"})).toBe(fingerprint);
 for(const patch of [{members:Uint8Array.of(3)},{players:Uint8Array.of(3)},{holdUnresolved:false},{teamChoices:[{kind:"player",source:"10",teamSeasonId:"other"}]},{detailChoices:{guardians:[]}},{roleChoices:[]},{contactMode:"fill-empty"}])expect(clubcornerRequestFingerprint({...files,...patch})).not.toBe(fingerprint);
});
it("recovers only the original actor/tenant/source/digest and request fingerprint with committed counts",async()=>{
 const f=setup(),r=await recoverClubcornerCommittedImport(f.db,context,clubcornerRequestFingerprint(files),digest);
 expect(f.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant",source:"CLUBCORNER:3502:GRAPH",actorUserId:"actor",reviewDigest:digest},take:2}));
 expect(r).toMatchObject({committed:true,replayed:true,issueCount:0,counts:{people:2,newPeople:2,newGuardians:1,heldPeople:1}});
 expect(await recoverClubcornerCommittedImport(f.db,context,"b".repeat(64),digest)).toBeNull();
 f.findMany.mockResolvedValue([]);expect(await recoverClubcornerCommittedImport(f.db,context,summary.requestFingerprint,digest)).toBeNull();
});
it("exact retry recovers before changed guardian/held-subset inspection and performs no writes",async()=>{
 const f=setup(),inspect=vi.fn(async()=>{throw Error("Post-import canonical state changed");}),persist=vi.fn();
 const deps={authorize:async()=>context,policy:()=>({enabled:true as const,clubNumber:context.clubNumber}),inspect,loadSnapshot:vi.fn(),persist,recover:(c,fp,d)=>recoverClubcornerCommittedImport(f.db,c,fp,d)} as unknown as Parameters<typeof reviewClubcornerExecution>[3];
 expect((await reviewClubcornerExecution(context.tenantId,async()=>files,digest,deps)).replayed).toBe(true);expect(inspect).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();
 await expect(reviewClubcornerExecution(context.tenantId,async()=>({...files,members:Uint8Array.of(3)}),digest,deps)).rejects.toThrow(/changed/);expect(persist).not.toHaveBeenCalled();
});
it("fresh authorization and source binding precede any recovery lookup",async()=>{
 const recover=vi.fn();const read=vi.fn(async()=>files);
 const deps={authorize:async()=>null,policy:()=>({enabled:true,clubNumber:"3502"}),recover} as unknown as Parameters<typeof reviewClubcornerExecution>[3];
 await expect(reviewClubcornerExecution("tenant",read,digest,deps)).rejects.toThrow(/denied/);expect(read).not.toHaveBeenCalled();expect(recover).not.toHaveBeenCalled();
});
