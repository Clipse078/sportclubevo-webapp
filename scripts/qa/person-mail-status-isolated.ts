/**
 * QA-only real HTTP person mail status acceptance against disposable local PG17.
 * No remote DB, providers, production credentials or real club records.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { JSDOM } from "jsdom";
import { hashPassword } from "@/lib/auth/password";
import { createCookieJar } from "@/lib/acceptance/security-smoke/http-client";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";

const base = "http://127.0.0.1:3210";
const expectedDb = "sce_sponsoring_access_test";
const url = assertSafeTestDatabase();
assert.equal(process.env.APP_ENV, "test");
assert.equal(process.env.NODE_ENV, "test");
assert.equal(process.env.GITHUB_ACTIONS, "true");
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const target = new URL(url);
assert.equal(target.hostname, "127.0.0.1");
assert.equal(target.pathname, "/" + expectedDb);
assert.equal(process.env.APP_BASE_URL, base);
assert.equal(process.env.AUTH_URL, base);
for (const key of ["VERCEL", "VERCEL_ENV", "VERCEL_TARGET_ENV", "STAGE_DB_URL", "STAGE_DIRECT_URL", "PROD_DB_URL", "PROD_DIRECT_URL", "RESEND_API_KEY", "STRIPE_SECRET_KEY", "BLOB_READ_WRITE_TOKEN"]) {
  assert.ok(!process.env[key], "Unexpected deployed/provider environment: " + key);
}

const db = new Client({ connectionString: url });
const alpha = "sce-acceptance-access-alpha";
const beta = "sce-acceptance-access-beta";
const a = "sce-acceptance-access-sponsor-alpha";
const archived = "sce-acceptance-access-sponsor-archive";
const b = "sce-acceptance-access-sponsor-beta";
const aName = "Fictional Alpha Only Sponsor";
const archiveName = "Fictional Alpha Archived Sponsor";
const bName = "Fictional Beta Only Sponsor";
const password = randomBytes(24).toString("base64url");
const list = "/api/sponsoring/organisations";
const page = "/dashboard/sponsoring";
const path = (id: string) => list + "/" + id;
const user = (key: string) => "sce-acceptance-access-user-" + key;
const email = (key: string) => key + "@example.invalid";
const role = (key: string) => "sce-acceptance-access-role-" + key;
let passed = 0;

async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log("PASS " + name);
}

async function seed() {
  const identity = await db.query("SELECT current_database() AS db");
  assert.equal(identity.rows[0].db, expectedDb);
  const ledger = await db.query('SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
  assert.equal(ledger.rows[0].n, 353);
  for (const table of ["Tenant", "User", "SponsorOrganisation"]) {
    const result = await db.query('SELECT count(*)::int AS n FROM "' + table + '"');
    assert.equal(result.rows[0].n, 0, "Fresh synthetic DB must be empty: " + table);
  }
  const hash = await hashPassword(password);
  await db.query("BEGIN");
  try {
    for (const [id, name] of [[alpha, "Fictional Alpha Club"], [beta, "Fictional Beta Club"]]) {
      await db.query('INSERT INTO "Tenant" ("id","key","name","status","countryCode","sportCategory","locale","timezone","currency","websiteEnabled","approvedDataOnly","updatedAt") VALUES ($1,$1,$2,\'ACTIVE\',\'CH\',\'FOOTBALL\',\'de-CH\',\'Europe/Zurich\',\'CHF\',false,true,now())', [id, name]);
    }
    for (const [id, key] of [["access-perm-view", "sponsoring.view"], ["access-perm-manage", "sponsoring.manage"]]) {
      await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,\'SPONSORING\',\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING', [id, key]);
      const row = await db.query('SELECT "id","module","scope" FROM "Permission" WHERE "key"=$1', [key]);
      assert.equal(row.rows[0].module, "SPONSORING");
      assert.equal(row.rows[0].scope, "TENANT");
    }
    for (const [id, key] of [["comm-inbox-view", "communication.inbox.view"], ["comm-inbox-reply", "communication.inbox.reply"]]) {
      await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,\'COMMUNICATION\',\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING', [id,key]);
    }
    const roles = [
      { key: "viewer", tenant: alpha, perm: "sponsoring.view" },
      { key: "manager", tenant: alpha, perm: "sponsoring.manage" },
      { key: "admin", tenant: alpha, perm: null },
      { key: "beta-manager", tenant: beta, perm: "sponsoring.manage" },
      { key: "comm-reader", tenant: alpha, perm: "sponsoring.view" },
      { key: "comm-manager", tenant: alpha, perm: "sponsoring.manage" },
      { key: "inbox-only", tenant: alpha, perm: "communication.inbox.view" },
    ];
    for (const r of roles) {
      await db.query('INSERT INTO "Role" ("id","key","name","tenantId","scope","isSystem","updatedAt") VALUES ($1,$2,$3,$4,\'TENANT\',$5,now())',
        [role(r.key), r.key === "admin" ? getTenantClubAdminRoleKey(alpha) : role(r.key), "Fictional " + r.key, r.tenant, r.key === "admin"]);
      if (r.perm) await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3',
        ["sce-acceptance-access-rp-" + r.key, role(r.key), r.perm]);
    }
    for (const [r,k] of [["comm-reader","communication.inbox.view"],["comm-manager","communication.inbox.reply"]]) {
      await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3', ["comm-rp-extra-"+r,role(r),k]);
    }
    for (const [key, tenant, roleKey] of [
      ["viewer", alpha, "viewer"], ["manager", alpha, "manager"], ["admin", alpha, "admin"],
      ["denied", alpha, null], ["revocable", alpha, "viewer"], ["revocable-admin", alpha, "admin"],
      ["beta-manager", beta, "beta-manager"], ["comm-reader",alpha,"comm-reader"], ["comm-manager",alpha,"comm-manager"], ["inbox-only",alpha,"inbox-only"],
    ]) {
      await db.query('INSERT INTO "User" ("id","email","passwordHash","firstName","lastName","tenantId","updatedAt") VALUES ($1,$2,$3,\'Fictional\',$4,$5,now())', [user(key!), email(key!), hash, key, tenant]);
      await db.query('INSERT INTO "TenantMembership" ("id","tenantId","userId","isActive","updatedAt") VALUES ($1,$2,$3,true,now())', [user(key!) + "-membership", tenant, user(key!)]);
      if (roleKey) await db.query('INSERT INTO "UserRole" ("id","userId","roleId","tenantId") VALUES ($1,$2,$3,$4)', [user(key!) + "-role", user(key!), role(roleKey), tenant]);
    }
    for (const [id, tenant, name, status] of [[a, alpha, aName, "ACTIVE"], [archived, alpha, archiveName, "INACTIVE"], [b, beta, bName, "ACTIVE"]]) {
      await db.query('INSERT INTO "SponsorOrganisation" ("id","tenantId","name","status","updatedAt") VALUES ($1,$2,$3,$4::"SponsorOrganisationStatus",now())', [id, tenant, name, status]);
    }
    for (const [id,t,sponsor,subject] of [["comm-alpha",alpha,a,"Fictional Alpha private message"],["comm-beta",beta,b,"Fictional Beta private message"],["comm-archive",alpha,archived,"Fictional archived private message"]]) {
      await db.query('INSERT INTO "CommunicationThread" ("id","tenantId","targetType","targetId","inboundReplyToken","updatedAt") VALUES ($1,$2,\'SPONSOR_ORGANISATION\',$3,$4,now())',[id,t,sponsor,randomBytes(24).toString("hex")]);
      await db.query('INSERT INTO "CommunicationMessage" ("id","tenantId","threadId","direction","subject","bodyText","fromAddress","status","receivedAt","updatedAt") VALUES ($1,$2,$3,\'INBOUND\',$4,$4,\'fictional@example.invalid\',\'RECEIVED\',now(),now())',[id+"-message",t,id,subject]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
  console.log("Seeded exactly two fictional tenants, ten users and three sponsors in disposable database.");
}

function client() {
  const jar = createCookieJar();
  async function request(method: string, p: string, body?: unknown, form = false) {
    const dest = new URL(p, base);
    assert.equal(dest.origin, base);
    const headers = new Headers({ Accept: p.startsWith("/api/") ? "application/json" : "text/html" });
    const cookie = jar.headerValue();
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) {
      headers.set("Content-Type", form ? "application/x-www-form-urlencoded" : "application/json");
      if (form) headers.set("X-Auth-Return-Redirect", "1");
    }
    const response = await fetch(dest, {
      method, headers, redirect: "manual", signal: AbortSignal.timeout(120_000),
      body: body === undefined ? undefined : form ? String(body) : JSON.stringify(body)
    });
    jar.ingest(response.headers);
    const text = await response.text();
    return { status: response.status, headers: response.headers, text,
      json: () => JSON.parse(text) };
  }
  async function login(key: string, tenant: string) {
    const csrf = await request("GET", "/api/auth/csrf");
    assert.equal(csrf.status, 200, "CSRF");
    const token = csrf.json().csrfToken;
    assert.ok(typeof token === "string" && token.length > 0);
    const response = await request("POST", "/api/auth/callback/credentials",
      new URLSearchParams({ csrfToken: token, email: email(key), password, callbackUrl: base + "/dashboard" }), true);
    assert.ok(response.status >= 200 && response.status < 400, "Credential login response " + response.status);
    assert.ok(jar.hasAuthSessionCookie(), "No session cookie for fictional " + key);
    const session = await request("GET", "/api/auth/session");
    assert.equal(session.status, 200);
    const u = session.json().user;
    assert.equal(u?.email, email(key), "Wrong authenticated user");
    assert.equal(u?.activeTenantId, tenant, "Wrong active tenant");
  }
  return { request, login, cookies: () => jar.headerValue() };
}

type TestClient = ReturnType<typeof client>;
async function status(c: TestClient, method: string, p: string, expected: number, body?: unknown) {
  const r = await c.request(method, p, body);
  assert.equal(r.status, expected, method + " " + p + " status");
  return r;
}


import {CONSENT_CATEGORIES} from "@/lib/consent/categories";
import {createConsentTemplateVersion} from "@/lib/consent/template-version";


const profile=(id:string)=>"/dashboard/persons/"+id;
async function countSnapshot(){
 const tables=["Person","ConsentInvitationDelivery","PersonConsentDecision","ConsentDispatchSetting","ConsentDispatchJob","RolePermission","UserRole"];
 return Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.query('SELECT count(*)::int n FROM "'+table+'"')).rows[0].n])));
}
async function main(){
 await db.connect();
 try {
 await seed();
 for(const [key,roles] of [["people.view",["viewer","manager","admin","beta-manager"]],["consent.media.view",["manager","admin","beta-manager"]],["people.contact.view",["admin","beta-manager"]]] as const){
   await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,\'PEOPLE\',\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING',["qa-mail-perm-"+key,key]);
   for(const k of roles) await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3 ON CONFLICT ("roleId","permissionId") DO NOTHING',["qa-mail-"+k+key,role(k),key]);
 }
 for(const [tenant,name] of [[alpha,"Alpha"],[beta,"Beta"]]){
   for(const label of ["Operator","Sent","Uncertain","None"]){
     await db.query('INSERT INTO "Person" ("id","tenantId","firstName","lastName","displayName","email","dateOfBirth","updatedAt") VALUES ($1,$2,\'Fictional\',$3,$4,$5,$6,now())',["qa-mail-"+name+"-"+label,tenant,label,"QA "+name+" "+label,"qa-"+name.toLowerCase()+"-"+label.toLowerCase()+"@example.invalid",new Date("1990-01-01")]);
   }
   const wording={locale:"de-CH",title:"Fictional approved wording",introduction:"Example introduction",controller:"Fictional club",withdrawalInstructions:"Contact the club",privacyNotice:"Example notice",choiceMode:"CLUB_MEDIA",purposes:CONSENT_CATEGORIES.map(category=>({category,label:"Example",description:"Example purpose"}))};
   const ver="qa-mail-template-"+name;
   const version=createConsentTemplateVersion({tenantId:tenant,versionId:ver},wording);
   await db.query('INSERT INTO "PersonConsentTemplateVersion" ("id","tenantId","locale","wordingJson","wordingHash","status") VALUES ($1,$2,\'de-CH\',$3::jsonb,$4,\'DRAFT\')',[ver,tenant,JSON.stringify(version.wording),version.wordingHash]);
   await db.query('UPDATE "PersonConsentTemplateVersion" SET "status"=\'APPROVED\',"approvedByPersonId"=$2,"approvedAt"=now() WHERE id=$1',[ver,"qa-mail-"+name+"-Operator"]);
   for(const [label,state] of [["Sent","SENT"],["Uncertain","UNCERTAIN"]]){
     const person="qa-mail-"+name+"-"+label,link=person+"-link";
     await db.query('INSERT INTO "PersonConsentInvitationLink" ("id","tenantId","subjectPersonId","responderPersonId","issuedByPersonId","templateVersionId","wordingHash","tokenHash","expiresAt") VALUES ($1,$2,$3,$3,$4,$5,$6,$7,now()+interval \'7 days\')',[link,tenant,person,"qa-mail-"+name+"-Operator",ver,version.wordingHash,randomBytes(32).toString("hex")]);
     await db.query('INSERT INTO "ConsentInvitationDelivery" ("id","tenantId","invitationId","dedupeKey","createdByPersonId","updatedAt","expiresAt","state","attempts","sentAt","providerMessageId") VALUES ($1,$2,$3,$4,$5,now(),now()+interval \'7 days\',$6,1,$7,$8)',[person+"-delivery",tenant,link,randomBytes(32).toString("hex"),"qa-mail-"+name+"-Operator",state,state==="SENT"?new Date("2026-12-23T09:04:05.000Z"):null,state==="SENT"?"synthetic-confirmed-provider-id":null]);
   }
 }
 const snapshot=await countSnapshot();
 const [operator,reader,limited,betaUser,denied]=[client(),client(),client(),client(),client()];
 await operator.login("admin",alpha);await reader.login("manager",alpha);await limited.login("viewer",alpha);await betaUser.login("beta-manager",beta);await denied.login("denied",alpha);
 const sent="qa-mail-Alpha-Sent";
 const view=async (c:TestClient,id:string)=>{
   const r=await status(c,"GET",profile(id),200);
   const dom=new JSDOM(r.text);
   const element=dom.window.document.querySelector('[aria-label="Datenschutz-Mail"]');
   return {label:element?.textContent??"",time:element?.querySelector("time")?.getAttribute("datetime"),text:element?.textContent??""};
 };
 await check("authorized confirmed status and timestamp, no recipient data",async()=>{
   const result=await view(operator,sent);
   assert.match(result.label,/Gesendet/);
   assert.equal(result.time,"2026-12-23T09:04:05.000Z");
   assert.match(result.label,/10:04:05/);
   assert.doesNotMatch(result.label,/@|An:|synthetic-confirmed-provider-id/);
   assert.match((await view(reader,sent)).label,/Gesendet/);
 });
 await check("unconfirmed and absent records are distinct",async()=>{
   assert.match((await view(operator,"qa-mail-Alpha-Uncertain")).label,/Versand unklar/);
   assert.match((await view(operator,"qa-mail-Alpha-None")).label,/Nicht gesendet/);
 });
 await check("media permission and tenant boundaries preserved",async()=>{
   assert.equal((await view(limited,sent)).label,"");
   for(const c of [betaUser,denied,client()]){
     const r=await c.request("GET",profile(sent));
     assert.ok(!r.text.includes("Datenschutz-Mail · Gesendet") && !r.text.includes("QA Alpha Sent"));
   }
   assert.match((await view(betaUser,"qa-mail-Beta-Sent")).label,/Gesendet/);
 });
 assert.deepEqual(await countSnapshot(),snapshot);
 console.log("PERSON MAIL ACCEPTANCE 3/3 passed with existing handoff facts only, no provider calls, no writes");
 } finally {await db.end();}
}
main().catch(e=>{console.error("PERSON MAIL ACCEPTANCE FAILED",e);process.exitCode=1;});
