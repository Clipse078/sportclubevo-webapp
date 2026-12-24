import {describe,it,expect} from "vitest";
import {createHash} from "node:crypto";
import {classifyContactReview,type ContactReviewProfile,type ContactReviewSource} from "../contact-review-classifier";
import {normalizeImportContactSnapshot} from "../../people/import-contacts";
const today="2026-12-22",threshold="2008-12-22";
const profile=(birth="2014-01-01"):ContactReviewProfile=>({id:"p",dateOfBirth:new Date(birth),email:null,guardianRelationshipsAsChild:[],externalIdentities:[{source:"CLUBCORNER:MEMBER",externalPersonId:"CSV-1"}]});
const source=(guardians:{sourceSlot:number;name:string;email:string;phone:string}[]=[],own="",business=""):ContactReviewSource=>{
 const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:own,business},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians});
 return {personId:"p",source:"CLUBCORNER:MEMBER",externalPersonId:"CSV-1",contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")};
};
const guardian=(sourceSlot:number,name:string,email:string)=>({sourceSlot,name,email,phone:""});
const classify=(p:ContactReviewProfile,rows:ContactReviewSource[],overflow=false)=>classifyContactReview(p,rows,today,threshold,overflow);
describe("CSV contact availability",()=>{
 it("recognises an adult's own CSV email without turning it into a delivery route",()=>{
  expect(classify(profile("1990-01-01"),[source([],"adult@example.invalid")])).toEqual({group:"CSV-E-Mail vorhanden",review:false});
 });
 it("does not use a minor's private email as parent evidence",()=>{
  expect(classify(profile(),[source([],"child@example.invalid")]).review).toBe(true);
 });
 it("accepts two explicit parent slots without inferring authority, and deduplicates repeated imports",()=>{
  const row=source([guardian(1,"Parent One","one@example.invalid"),guardian(2,"Parent Two","two@example.invalid")]);
  expect(classify(profile(),[row,row])).toEqual({group:"CSV-Elternkontakt vorhanden",review:false});
 });
 it("holds conflicting, invalid, mismatched or excessive snapshots",()=>{
  const a=source([guardian(1,"Parent One","one@example.invalid")]);
  const b=source([guardian(1,"Parent Two","two@example.invalid")]);
  for(const rows of [[a,b],[{...a,personId:"other"}],[{...a,fingerprint:"invalid"}],[{...a,externalPersonId:"wrong"}]])expect(classify(profile(),rows).review).toBe(true);
  expect(classify(profile(),[a],true).review).toBe(true);
 });
 it("accepts a usable parent's CSV mailbox without a name",()=>{
  expect(classify(profile(),[source([guardian(1,"","one@example.invalid")])])).toEqual({group:"CSV-Elternkontakt vorhanden",review:false});
 });
 it("rejects normalized mailbox substitution and conflicting source identities",()=>{
  const a=source([],"é@example.invalid");
  const contactJson={...(a.contactJson as object),emails:{private:"e\u0301@example.invalid",business:""}};
  expect(classify(profile("1990-01-01"),[{...a,contactJson}]).review).toBe(true);
  expect(classify({...profile(),externalIdentities:[...profile().externalIdentities,{source:"CLUBCORNER:MEMBER",externalPersonId:"CSV-2"}]},[source([guardian(1,"Parent","parent@example.invalid")])]).review).toBe(true);
 });
 it("uses canonical linked and own contacts; missing birth is still an exception",()=>{
  expect(classify({...profile(),guardianRelationshipsAsChild:[{guardianPerson:{email:"parent@example.invalid"}}]},[]).group).toBe("Elternkontakt verknüpft");
  expect(classify({...profile("1990-01-01"),email:"adult@example.invalid"},[]).group).toBe("Eigene E-Mail vorhanden");
  expect(classify({...profile(),dateOfBirth:null},[]).review).toBe(true);
 });
});
