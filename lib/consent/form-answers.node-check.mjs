import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const {consentFormSelections:selections}=await import("./form-answers.ts");
test("form drafts never supply a default consent answer",()=>{
 assert.equal(selections({},false),null);
 assert.equal(selections({[CONSENT_CATEGORIES[0]]:"GRANTED"},false),null);
});
test("all independent explicit denials form an exact nine-purpose submission",()=>{
 const draft=Object.fromEntries(CONSENT_CATEGORIES.map(category=>[category,"DENIED"]));
 assert.equal(selections(draft,false).length,9);
 assert.ok(selections(draft,false).every(answer=>answer.decision==="DENIED"));
});
test("withdrawal mode requires a real withdrawal and never submits unchanged purposes",()=>{
 const draft=Object.fromEntries(CONSENT_CATEGORIES.map(category=>[category,"UNCHANGED"]));
 assert.equal(selections(draft,true),null);draft.SPONSOR_ADVERTISING="WITHDRAWN";
 assert.deepEqual(selections(draft,true),[{category:"SPONSOR_ADVERTISING",decision:"WITHDRAWN"}]);
 draft.WEBSITE_GROUP_PHOTOS="GRANTED";assert.equal(selections(draft,true),null);
});
