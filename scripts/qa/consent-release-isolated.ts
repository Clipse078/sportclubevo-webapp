/**
 * QA-only real HTTP consent review acceptance against disposable local PG17.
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

const privacyPage="/dashboard/mitglieder?datenschutz=1";
async function snapshot(){
 const tables=["ConsentInvitationDelivery","PersonConsentDecision","ConsentDispatchSetting","ConsentDispatchJob","PersonConsentTemplateVersion","RolePermission","UserRole"];
 const rows=await Promise.all(tables.map(async table=>[table,(await db.query('SELECT count(*)::int AS n FROM "'+table+'"')).rows[0].n]));
 return Object.fromEntries(rows);
}
async function main(){
 await db.connect();
 try{
 await seed();
 for(const [key,module] of [["users.manage_memberships","USERS"],["people.view","PEOPLE"],["people.contact.view","PEOPLE"],["consent.link.issue","PEOPLE"],["consent.audit.view","PEOPLE"],["consent.media.view","PEOPLE"]]){
   await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,$3::"PermissionModule",\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING',["qa-consent-catalog-"+key,key,module]);
   for(const k of ["admin","beta-manager"])await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3 ON CONFLICT ("roleId","permissionId") DO NOTHING',["qa-consent-"+k+key,role(k),key]);
 }
 for(const [tenant,k,name] of [[alpha,"admin","Alpha"],[beta,"beta-manager","Beta"]]){
   await db.query('INSERT INTO "Person" ("id","tenantId","userId","firstName","lastName","displayName","updatedAt") VALUES ($1,$2,$3,\'Fictional\',\'Operator\',$4,now())',["qa-consent-operator-"+name,tenant,user(k),"QA "+name+" Operator"]);
   await db.query('INSERT INTO "Person" ("id","tenantId","firstName","lastName","displayName","email","dateOfBirth","updatedAt") VALUES ($1,$2,\'Fictional\',\'Member\',$3,$4,$5,now())',["qa-consent-member-"+name,tenant,"QA "+name+" Member","qa-"+name.toLowerCase()+"@example.invalid",new Date("1990-01-01")]);
   await db.query('INSERT INTO "PersonMembership" ("id","tenantId","personId","startsAt","updatedAt") VALUES ($1,$2,$3,$4,now())',["qa-consent-membership-"+name,tenant,"qa-consent-member-"+name,new Date("2020-01-01")]);
 }
 const wording={locale:"de-CH",title:"Fictional approved wording",introduction:"Example introduction",controller:"Fictional club",withdrawalInstructions:"Contact the club",privacyNotice:"Example notice",choiceMode:"CLUB_MEDIA",purposes:CONSENT_CATEGORIES.map(category=>({category,label:"Example",description:"Example purpose"}))};
 const version=createConsentTemplateVersion({tenantId:beta,versionId:"qa-consent-beta-version"},wording);
 await db.query('INSERT INTO "PersonConsentTemplateVersion" ("id","tenantId","locale","wordingJson","wordingHash","status") VALUES ($1,$2,\'de-CH\',$3::jsonb,$4,\'DRAFT\')',["qa-consent-beta-version",beta,JSON.stringify(version.wording),version.wordingHash]);
 await db.query('UPDATE "PersonConsentTemplateVersion" SET "status"=\'APPROVED\',"approvedByPersonId"=$2,"approvedAt"=now() WHERE "id"=$1',["qa-consent-beta-version","qa-consent-operator-Beta"]);
 const admin=client(),betaAdmin=client(),denied=client(),anonymous=client();
 await admin.login("admin",alpha);await betaAdmin.login("beta-manager",beta);await denied.login("denied",alpha);
 const before=await snapshot();
 await check("anonymous and unrelated users cannot access consent review",async()=>{
   for(const c of [anonymous,denied]){
    const r=await c.request("GET",privacyPage);
    assert.ok(!r.text.includes("QA Alpha Member")&&!r.text.includes("Ersteinladung"));
   }
 });
 const {execFileSync}=await import("node:child_process");
 execFileSync("npx",["--no-install","playwright","install","--with-deps","chromium"],{stdio:"inherit"});
 const {chromium}=await import("playwright");
 const browser=await chromium.launch({headless:true,proxy:{server:"http://127.0.0.1:1",bypass:"127.0.0.1,localhost"}});
 const cookies=(c:TestClient)=>c.cookies().split("; ").filter(Boolean).map(v=>{const i=v.indexOf("=");return{name:v.slice(0,i),value:v.slice(i+1),url:base};});
 try{
 await check("compact NEW recipient held when approved policy absent in Alpha",async()=>{
  for(const width of [320,390,1440]){
   const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});await ctx.addCookies(cookies(admin));const p=await ctx.newPage();const errors:string[]=[];p.on("pageerror",e=>errors.push(e.name));
   const started=performance.now();await p.goto(base+privacyPage,{waitUntil:"domcontentloaded"});
   await p.getByRole("heading",{name:"Versandcenter"}).waitFor({timeout:120000});
   assert.ok(await p.getByText("Keine eindeutige freigegebene Datenschutzerklärung vorhanden.",{exact:false}).isVisible());
   assert.ok(await p.getByRole("heading",{name:"Ersteinladung · 0 Kontakte"}).isVisible());
   assert.equal(await p.getByRole("button",{name:"0 Empfänger auswählen"}).isEnabled(),false);
   assert.equal(await p.getByText("QA Beta Member",{exact:true}).count(),0);
   assert.equal(await p.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)),0);
   assert.deepEqual(errors,[]);
   console.log("CONSENT HOLD BROWSER "+JSON.stringify({width,readyMs:Math.round(performance.now()-started),overflow:0,pageErrors:0}));
   await ctx.close();
  }
 });
 await check("verified wording in Beta allows only its own compact NEW candidate",async()=>{
   const ctx=await browser.newContext({viewport:{width:390,height:900},reducedMotion:"reduce"});await ctx.addCookies(cookies(betaAdmin));const p=await ctx.newPage();
   await p.goto(base+privacyPage,{waitUntil:"domcontentloaded"});
   await p.getByRole("heading",{name:"Versandcenter"}).waitFor({timeout:120000});
   assert.ok(await p.getByRole("heading",{name:"Ersteinladung · 1 Kontakte"}).isVisible());
   assert.ok(await p.getByRole("button",{name:"1 Empfänger auswählen"}).isEnabled());
   assert.equal(await p.getByText("Keine eindeutige freigegebene Datenschutzerklärung vorhanden.",{exact:false}).count(),0);
   assert.equal(await p.getByText("QA Alpha Member",{exact:true}).count(),0);
   await ctx.close();
 });
 }finally{await browser.close()}
 assert.deepEqual(await snapshot(),before,"review must not write or send");
 console.log("CONSENT RELEASE ACCEPTANCE "+passed+"/3 scenarios passed; synthetic local membership, no send, no report scheduling, no live grants.");
 }finally{await db.end()}
}
main().catch(e=>{console.error("CONSENT RELEASE ACCEPTANCE FAILED after "+passed+" cases:",e instanceof Error?e.message:"unknown");process.exitCode=1;});
