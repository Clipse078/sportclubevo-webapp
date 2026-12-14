import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {issueConsentEmailChallenge:issue,verifyConsentEmailChallenge:verify,resolveConsentMailboxSession:session}=await import("./email-challenges.ts");
const {createConsentEmailCode,consentRecipientHash,matchesConsentEmailCode,normalizedConsentEmail}=await import("./email-code-core.ts");
const {consentLinkTokenHash}=await import("./invitation-links.ts");
const key=Buffer.alloc(32,7),token=Buffer.alloc(32,4).toString("base64url");
function fixture(){
 const state={date:new Date("2026-12-14T22:00:00Z"),email:"parent@example.invalid",rows:[],sent:[],allowed:true};
 const link={id:"invite",tenantId:"a",responderPersonId:"guardian",subjectPersonId:"child",templateVersionId:"v1",wordingHash:"a".repeat(64),tokenHash:consentLinkTokenHash(token),expiresAt:new Date(state.date.getTime()+86400000),revokedAt:null};
 const matches=(row,where)=>Object.entries(where).every(([k,v])=>{
  if(k==="template")return true;
  if(v&&typeof v==="object"){if("gt" in v)return row[k]>v.gt;if("not" in v)return row[k]!==v.not;}
  return row[k]===v;
 });
 const tx={$queryRaw:async()=>[],personConsentInvitationLink:{findFirst:async({where})=>matches(link,where)?link:null},person:{findFirst:async({where})=>where.tenantId==="a"&&where.id==="guardian"?{email:state.email}:null},
  personConsentEmailChallenge:{
   findFirst:async({where,orderBy})=>{const rows=state.rows.filter(row=>matches(row,where));if(orderBy)rows.sort((a,b)=>b.createdAt-a.createdAt);return rows[0]??null;},
   create:async({data})=>{const row={attempts:0,deliveryState:"PENDING",invalidatedAt:null,verifiedAt:null,sessionHash:null,sessionExpiresAt:null,...data};state.rows.push(row);return row;},
   updateMany:async({where,data})=>{let count=0;for(const row of state.rows)if(matches(row,where)){Object.assign(row,data);count++;}return {count};},
   update:async({where,data})=>Object.assign(state.rows.find(row=>row.id===where.id),data),
  }};
 const deps={db:{$transaction:async work=>{const before=structuredClone(state.rows);try{return await work(tx);}catch(e){state.rows=before;throw e;}}},now:()=>new Date(state.date),deliveryEnabled:true,activeSecretVersion:"v1",secret:version=>version==="v1"?key:undefined,throttle:async()=>state.allowed,deliver:async input=>{state.sent.push(input);}};
 return {state,link,deps};
}
test("codes are HMAC-bound to tenant challenge invitation and recipient with strong server secrets",()=>{
 const recipientHash=consentRecipientHash("a","parent@example.invalid",key),scope={tenantId:"a",invitationId:"i",challengeId:"c",recipientHash};
 const value=createConsentEmailCode(scope,key);assert.match(value.code,/^\d{6}$/);assert.notEqual(value.codeHash,value.code);assert.equal(matchesConsentEmailCode(scope,value.code,value.codeHash,key),true);
 for(const change of [{tenantId:"b"},{challengeId:"other"},{invitationId:"other"},{recipientHash:"b".repeat(64)}])assert.equal(matchesConsentEmailCode({...scope,...change},value.code,value.codeHash,key),false);
 assert.throws(()=>createConsentEmailCode(scope,Buffer.alloc(8)));
 assert.notEqual(consentRecipientHash("b","parent@example.invalid",key),recipientHash);
 assert.equal(normalizedConsentEmail("  Parent@EXAMPLE.invalid "),"Parent@example.invalid");assert.equal(normalizedConsentEmail("bad address@example.invalid"),null);
});
test("issue uses canonical email stores no raw code or email and honours delivery disablement",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps);assert.equal(f.state.sent[0].recipient,"parent@example.invalid");
 const row=f.state.rows[0];assert.equal(Object.values(row).includes(f.state.sent[0].code),false);assert.equal(JSON.stringify(row).includes("parent@example.invalid"),false);assert.equal(row.deliveryState,"SENT");assert.equal(challenge.challengeId,row.id);
 const g=fixture();g.deps.deliveryEnabled=false;await assert.rejects(issue("a",token,g.deps));assert.equal(g.state.rows.length,0);assert.equal(g.state.sent.length,0);
});
test("five failed attempts commit and lock the code even when the correct code follows",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps),correct=f.state.sent[0].code,wrong=correct==="000000"?"000001":"000000";
 for(let n=1;n<=5;n++){assert.equal(await verify("a",token,challenge.challengeId,wrong,f.deps),null);assert.equal(f.state.rows[0].attempts,n);}
 assert.equal(await verify("a",token,challenge.challengeId,correct,f.deps),null);assert.equal(f.state.rows[0].verifiedAt,null);
});
test("successful codes are single-use and return mailbox identity without granting authority",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps),result=await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps);
 assert.ok(result);assert.equal(JSON.stringify(f.state.rows[0]).includes(result.sessionToken),false);
 assert.equal(await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps),null);
 const identity=await session("a",token,result.sessionToken,f.deps);assert.equal(identity.subjectPersonId,"child");assert.equal(identity.responderPersonId,"guardian");
 for(const absent of ["authorityEvidenceId","permissions","consent","email"])assert.equal(absent in identity,false);
});
test("resends have a cooldown and invalidate prior challenges and mailbox sessions",async()=>{
 const f=fixture(),first=await issue("a",token,f.deps),verified=await verify("a",token,first.challengeId,f.state.sent[0].code,f.deps);
 await assert.rejects(issue("a",token,f.deps),/too soon/);f.state.date=new Date(f.state.date.getTime()+61000);
 const second=await issue("a",token,f.deps);assert.notEqual(second.challengeId,first.challengeId);
 assert.equal(await session("a",token,verified.sessionToken,f.deps),null);assert.equal(await verify("a",token,first.challengeId,f.state.sent[0].code,f.deps),null);
});
test("changed recipient expired challenges revoked invitations and throttling fail closed",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps);f.state.email="other@example.invalid";
 assert.equal(await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps),null);assert.ok(f.state.rows[0].invalidatedAt);
 const g=fixture(),expired=await issue("a",token,g.deps);g.state.date=new Date(g.state.date.getTime()+600001);assert.equal(await verify("a",token,expired.challengeId,g.state.sent[0].code,g.deps),null);
 const h=fixture();h.link.revokedAt=h.state.date;await assert.rejects(issue("a",token,h.deps));assert.equal(h.state.sent.length,0);
 const denied=fixture();denied.state.allowed=false;await assert.rejects(issue("a",token,denied.deps));assert.equal(denied.state.rows.length,0);
});
test("failed delivery cannot leave a verifiable pending code",async()=>{
 const f=fixture();f.deps.deliver=async()=>{throw Error("provider private details");};
 await assert.rejects(issue("a",token,f.deps),/Consent email unavailable/);assert.equal(f.state.rows[0].deliveryState,"FAILED");assert.equal(f.state.rows[0].verifiedAt,null);
});
