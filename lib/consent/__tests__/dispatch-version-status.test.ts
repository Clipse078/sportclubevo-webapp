import {describe,it,expect} from "vitest";
import {CONSENT_CATEGORIES} from "../categories";
import {createConsentTemplateVersion} from "../template-version";
import {currentDispatchMediaVersion,requiresDispatchVersionReview} from "../dispatch-version-status";
import {isFirstDispatchCandidate} from "../dispatch-plan";

const tenantId="fictional-club";
const wording={locale:"de-CH",title:"Example",introduction:"Example introduction",controller:"Fictional club",withdrawalInstructions:"Contact the club",privacyNotice:"Example notice",
 purposes:CONSENT_CATEGORIES.map(category=>({category,label:"Example",description:"Example purpose"}))};
function template(id:string,media=true){
 const version=createConsentTemplateVersion({tenantId,versionId:id},media?{...wording,choiceMode:"CLUB_MEDIA"}:wording);
 return {id,wordingJson:version.wording,wordingHash:version.wordingHash};
}
describe("dispatch report version review",()=>{
 it("only identifies renewal against exactly one integrity-verified approved media version",()=>{
  const current=currentDispatchMediaVersion(tenantId,[template("other",false),template("current")]);
  expect(current).toBe("current");
  expect(requiresDispatchVersionReview(current,"previous")).toBe(true);
  expect(requiresDispatchVersionReview(current,"current")).toBe(false);
  expect(requiresDispatchVersionReview(current,null)).toBe(false);
 });
 it("does not label missing, ambiguous, corrupted or over-limit policies as renewal",()=>{
  const a=template("a"),b=template("b");
  for(const templates of [[],[template("nonmedia",false)],[a,b],[{...a,wordingHash:"bad"}],[a,{...template("nonmedia",false),wordingHash:"bad"}],Array.from({length:21},(_,i)=>template("v"+i,false))]){
   const current=currentDispatchMediaVersion(tenantId,templates);
   expect(current).toBeNull();
   expect(requiresDispatchVersionReview(current,"previous")).toBe(false);
  }
 });
});

describe("compact first-invitation projection",()=>{
 it("holds NEW recipients without explicit verified current wording even when history is omitted",()=>{
  const row={member:true,mail:"NEW",age:"ADULT"};
  expect(isFirstDispatchCandidate(row)).toBe(false);
  expect(isFirstDispatchCandidate({...row,policyReady:false})).toBe(false);
  expect(isFirstDispatchCandidate({...row,policyReady:true})).toBe(true);
  expect(isFirstDispatchCandidate({...row,policyReady:true,age:"UNKNOWN"})).toBe(false);
  expect(isFirstDispatchCandidate({...row,policyReady:true,age:undefined})).toBe(false);
  expect(isFirstDispatchCandidate({...row,policyReady:true,adulthood:true})).toBe(false);
  expect(isFirstDispatchCandidate({...row,policyReady:true,member:false})).toBe(false);
  expect(isFirstDispatchCandidate({...row,policyReady:true,member:false,csvMember:true})).toBe(true);
 });
});
