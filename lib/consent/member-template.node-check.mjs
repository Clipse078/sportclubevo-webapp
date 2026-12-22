import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {templateFields,buildMemberDraft}=await import("./member-template.ts");
const {invitationCopy}=await import("./invitation-copy.ts");
const {uniformMediaAnswer}=await import("./member-media-status.ts");
const {CLUB_IMAGE_CATEGORIES}=await import("./club-images.ts");
const {consentFormSelections}=await import("./form-answers.ts");
const {verifyConsentTemplateVersion}=await import("./template-version.ts");
const tenant={id:"one",name:"Testverein"};
const fields=templateFields(tenant,null,null);
test("draft stores exact mail and declaration and protects earlier wording",()=>{
 const a=buildMemberDraft(tenant,"v1",fields);
 const b=buildMemberDraft(tenant,"v2",{...fields,body:"Anderer Text"});
 assert.notEqual(a.media.wordingHash,b.media.wordingHash);
 assert.equal(a.media.wording.invitation.body,fields.body);
 assert.equal(a.policy.privacyNotice,fields.privacyNotice);
 assert.throws(()=>verifyConsentTemplateVersion({tenantId:"two",versionId:"v1"},a.media));
 assert.throws(()=>verifyConsentTemplateVersion({tenantId:"one",versionId:"v1"},{...a.media,wording:b.media.wording}));
 const restored=templateFields(tenant,{id:"v1",wordingJson:a.media.wording,wordingHash:a.media.wordingHash},{id:"v1",wordingJson:a.policy,wordingHash:a.policyHash});
 assert.deepEqual(restored,fields);
});
test("rejects injected mail headers, replacement links and blank fields",()=>{
 for(const value of [{subject:"Hallo\r\nBcc: x"},{body:"https://example.invalid/"},{body:"<a href='a'>test</a>"},{title:" "},{guardianDeclaration:""}])
  assert.throws(()=>buildMemberDraft(tenant,"v1",{...fields,...value}));
 const mail=invitationCopy(fields,"LINK","EXPIRY",true);
 assert.ok(mail.subject.startsWith("Erinnerung"));
 assert.equal(mail.text.split("LINK").length,2);
 assert.ok(mail.text.includes("EXPIRY"));
});
test("management shows only the authenticated responder's complete current decision",()=>{
 const scope={templateVersionId:"v1",wordingHash:"hash",responderPersonId:"adult"};
 const rows=CLUB_IMAGE_CATEGORIES.map(category=>({...scope,category,decision:"GRANTED",requestKey:"one",authority:{actorPersonId:"adult"}}));
 assert.equal(uniformMediaAnswer(rows,scope),"GRANTED");
 assert.equal(uniformMediaAnswer(rows,{...scope,responderPersonId:"other"}),null);
 assert.equal(uniformMediaAnswer(rows,{...scope,wordingHash:"different"}),null);
 assert.equal(uniformMediaAnswer(rows.slice(1),scope),null);
 assert.equal(uniformMediaAnswer([...rows.slice(1),{...rows[0],decision:"WITHDRAWN"}],scope),null);
 const draft={WEBSITE_GROUP_PHOTOS:"WITHDRAWN"};
 assert.equal(consentFormSelections(draft,false,"CLUB_MEDIA"),null);
 assert.equal(consentFormSelections(draft,false,"CLUB_MEDIA",true).length,6);
});

const {proposeTeamPhotoIntroduction,isClubTeamPhotoProposal,TEAM_PHOTO_NOTICE}=await import("./team-photo-proposal.ts");
const {consentAudienceBasis}=await import("./audience.ts");
test("invitation roles use immutable IDs, not display names or user options",()=>{
 assert.equal(consentAudienceBasis("same","same"),"SELF");
 assert.equal(consentAudienceBasis("child","parent"),"GUARDIAN");
});
test("club-specific team-photo proposal is idempotent and a separate hashed draft",()=>{
 const previous=buildMemberDraft(tenant,"v1",fields);
 const proposal=proposeTeamPhotoIntroduction(fields.introduction);
 assert.ok(isClubTeamPhotoProposal("fc-allschwil"));assert.ok(isClubTeamPhotoProposal("fcallschwil"));
 assert.equal(isClubTeamPhotoProposal("other-club"),false);
 assert.ok(proposal.includes(TEAM_PHOTO_NOTICE));assert.equal(proposeTeamPhotoIntroduction(proposal),proposal);
 assert.ok(proposal.includes("keine Rückmeldung, Ablehnung oder Widerruf"));
 assert.ok(proposal.includes("wird das Foto nicht veröffentlicht"));
 assert.equal(fields.introduction,previous.media.wording.introduction);
 const next=buildMemberDraft(tenant,"v2",{...fields,introduction:proposal});
 assert.notEqual(next.media.wordingHash,previous.media.wordingHash);
 assert.equal(next.media.wording.introduction,proposal);
 assert.equal(verifyConsentTemplateVersion({tenantId:"one",versionId:"v1"},previous.media).wording.introduction,fields.introduction);
});
