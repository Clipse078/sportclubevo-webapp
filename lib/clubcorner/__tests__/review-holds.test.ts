import {it,expect,vi} from "vitest";
import {inspectClubcornerUpload} from "../upload-preview";
import {reviewClubcornerExecution} from "../review-execution";
import {buildReviewedClubcornerGraph} from "../build-reviewed-graph";
import {validateClubcornerSourceReview} from "../review-holds";
import {readClubcornerUploadForm} from "../read-upload-form";
import {memberHeaders,playerHeaders} from "../parse-exports";
const csv=(headers:string[],rows:Record<number,string>[])=>new TextEncoder().encode(headers.join(";")+"\n"+rows.map(v=>headers.map((_,i)=>'"'+(v[i]??"").replaceAll('"','""')+'"').join(";")).join("\n"));
const member=(id:string,email="valid@example.invalid")=>({0:"Synthetic "+id,2:"Example",4:id,11:email,24:"2000-01-01"});
const files=(holdUnresolved?:unknown)=>({holdUnresolved,members:csv(memberHeaders,[member("ready"),member("held","")]),players:csv(playerHeaders,[{0:"Unmatched",2:"Example",23:"2000-01-01",24:"pass-held"}])});
const snapshot={tenantId:"tenant",apiSeasonId:2027,people:[],teams:[],mappings:[]};
const deps={authorize:async()=>({tenantId:"tenant",actorUserId:"actor",today:"2026-12-15"}),loadSnapshot:async()=>snapshot};
const inspect=(hold?:unknown)=>inspectClubcornerUpload("tenant",async()=>files(hold),1,deps);
it("defaults to blocking unresolved records and never silently holds them",async()=>{
 const result=await inspect();expect(result.source.sourceReview).toBeUndefined();expect(result.preview.requiresReview).toBe(true);
 expect(()=>buildReviewedClubcornerGraph(result.source)).toThrow(/Unresolved/);
});
it("explicit holding retains full source provenance and omits entire unresolved people and registrations",async()=>{
 const result=await inspect(true),graph=buildReviewedClubcornerGraph(result.source);
 expect(result.preview.requiresReview).toBe(false);expect(result.preview.holdReview).toMatchObject({includedPeople:1,includedNew:1,heldPeople:1,heldPlayers:1});
 expect(graph.entries.map(e=>e.member.personId)).toEqual(["ready"]);
 expect(graph.sourceReview).toMatchObject({sourcePeople:2,heldPeople:[{personId:"held",reasons:["missing-contact"]}],heldPlayers:[{passNumber:"pass-held",reason:"unmatched"}]});
 expect(validateClubcornerSourceReview(graph.sourceReview,["ready"])).toEqual(graph.sourceReview);
 expect(JSON.stringify(result.preview)).not.toContain("valid@example.invalid");
});
it("rejects malformed selection and empty included sets before persistence",async()=>{
 await expect(inspect("true")).rejects.toThrow(/Invalid/);
 const persist=vi.fn();const allHeld={...files(true),members:csv(memberHeaders,[member("held","")])};
 await expect(reviewClubcornerExecution("tenant",async()=>allHeld,"",{...deps,inspect:inspectClubcornerUpload,policy:()=>({enabled:true,clubNumber:"3502"}),persist})).rejects.toThrow(/Unresolved/);
 expect(persist).not.toHaveBeenCalled();
});
it("validates complete disjoint manifests and never permits held identities in the graph",async()=>{
 const manifest=(await inspect(true)).source.sourceReview!;
 for(const patch of [{membersSha256:"bad"},{sourcePeople:3},{heldPeople:[...manifest.heldPeople,...manifest.heldPeople]},{heldPlayers:[...manifest.heldPlayers,...manifest.heldPlayers]},{heldPeople:[{personId:"ready",reasons:["missing-contact"]}]}])expect(()=>validateClubcornerSourceReview({...manifest,...patch},["ready"])).toThrow(/Invalid/);
});
it("recomputes holds from fresh files and uses global counts across preview pages",async()=>{
 const many={...files(true),members:csv(memberHeaders,Array.from({length:121},(_,i)=>member(String(i),i<71?"":"valid@example.invalid")))};
 const persisted=vi.fn(async(_context,graph,confirmation)=>({digest:graph.sourceReview.membersSha256,committed:Boolean(confirmation),replayed:false,issues:[],people:graph.entries.length}));
 const d={...deps,inspect:inspectClubcornerUpload,policy:()=>({enabled:true as const,clubNumber:"3502"}),persist:persisted};
 const review=await reviewClubcornerExecution("tenant",async()=>many,"",d);
 expect(review.counts).toMatchObject({people:50,newPeople:50,heldPeople:71,heldPlayers:1});
 const changed={...many,members:csv(memberHeaders,[member("different"),member("held","")])};
 await expect(reviewClubcornerExecution("tenant",async()=>changed,review.digest,d)).rejects.toThrow(/Stale/);
 expect(persisted.mock.calls.every(c=>c[2]==="")).toBe(true);
});
it("rejects duplicate or invalid multipart hold flags before reading CSV bytes",async()=>{
 for(const values of [["true","false"],["yes"]]){
  const form=new FormData();form.set("members",new File(["synthetic"],"members.csv"));form.set("players",new File(["synthetic"],"players.csv"));for(const value of values)form.append("holdUnresolved",value);
  await expect(readClubcornerUploadForm(form)).rejects.toThrow(/Invalid Clubcorner hold/);
 }
});
