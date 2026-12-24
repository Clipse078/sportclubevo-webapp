/**
 * QA-only actual HTTP module acceptance against disposable local PG17.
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

const readerRoutes=[["/dashboard/persons","Personen"],["/dashboard/competitions","Wettkämpfe"],["/dashboard/events","Events"],["/dashboard/training","Trainings"],["/dashboard/tournamentcenter","Turniere"],["/dashboard/planner/week","Wochenplaner"],["/dashboard/website/news","News"]];
async function read(c:TestClient,p:string){
  const r=await status(c,"GET",p,200);const d=new JSDOM(r.text).window.document;
  return {r,d,headings:[...d.querySelectorAll("h1,h2")].map(x=>x.textContent?.trim())};
}
async function recordSet(){
 const results=await Promise.all([
   db.query('SELECT "id","tenantId","displayName","isActive" FROM "Person" ORDER BY "id"'),
   db.query('SELECT "id","tenantId","officialName","isArchived" FROM "Competition" ORDER BY "id"'),
   db.query('SELECT "id","roleId","userId","tenantId" FROM "UserRole" ORDER BY "id"'),
   db.query('SELECT "roleId","permissionId" FROM "RolePermission" ORDER BY "roleId","permissionId"')
 ]);
 return results.map(r=>r.rows);
}
async function main(){
 await db.connect();
 try{
   await seed();
   // Migrations alone don't populate all production permission catalog rows.
   for(const [perm,module] of [["people.view","PEOPLE"],["competitions.view","COMPETITIONS"],["events.view","EVENTS"],["trainings.view","TRAININGS"],["news.view","NEWS"]]){
     await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,$3::"PermissionModule",\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING',["qa-module-catalog-"+perm,perm,module]);
   }
   await db.query('UPDATE "Tenant" SET "websiteEnabled"=true WHERE "id" IN ($1,$2)',[alpha,beta]);
   for(const k of ["viewer","beta-manager"]){
     for(const perm of ["people.view","competitions.view","events.view","trainings.view","news.view"]){
      const r=await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3 RETURNING "id"',[k+"-"+perm,role(k),perm]);
      assert.equal(r.rowCount,1,"Fixture catalog key "+perm);
     }
   }
   for(const [key,tenant] of [["Alpha",alpha],["Beta",beta]]) {
     await db.query('INSERT INTO "Person" ("id","tenantId","firstName","lastName","displayName","updatedAt") VALUES ($1,$2,$3,$4,$5,now())',["qa-module-person-"+key,tenant,"Fictional","Private "+key,"Fictional "+key+" Directory Person"]);
   }
   await db.query('INSERT INTO "Competition" ("id","tenantId","provider","officialName","updatedAt") SELECT $1 || i,$2,\'MANUAL\',\'Fictional Alpha Cup \' || lpad(i::text,3,\'0\'),now() FROM generate_series(1,30) AS i',["qa-alpha-cup-",alpha]);
   await db.query('INSERT INTO "Competition" ("id","tenantId","provider","officialName","updatedAt") VALUES ($1,$2,\'MANUAL\',\'Fictional Beta Cup Only\',now())',["qa-beta-cup",beta]);
   const original=await recordSet();
   const reader=client(),betaReader=client(),denied=client(),admin=client();
   await reader.login("viewer",alpha);await betaReader.login("beta-manager",beta);await denied.login("denied",alpha);await admin.login("admin",alpha);
   await check("tenant person directory only renders own fictional record",async()=>{
     const a=await read(reader,"/dashboard/persons"),b=await read(betaReader,"/dashboard/persons");
     assert.ok(a.r.text.includes("Fictional Alpha Directory Person"));assert.ok(!a.r.text.includes("Fictional Beta Directory Person"));
     assert.ok(b.r.text.includes("Fictional Beta Directory Person"));assert.ok(!b.r.text.includes("Fictional Alpha Directory Person"));
     await status(reader,"POST","/api/people",403,{firstName:"Fictional",lastName:"Denied"});
     assert.deepEqual(await recordSet(),original);
   });
   await check("competition directory paginates and searches all own records with no foreign results",async()=>{
     const first=await read(reader,"/dashboard/competitions");
     assert.ok(first.r.text.includes("Fictional Alpha Cup 025"));assert.ok(!first.r.text.includes("Fictional Alpha Cup 030"));
     const next=await read(reader,"/dashboard/competitions?page=2");
     assert.ok(next.r.text.includes("Fictional Alpha Cup 030"));assert.ok(!next.r.text.includes("Fictional Beta Cup Only"));
     const search=await read(reader,"/dashboard/competitions?search=Fictional%20Alpha%20Cup%20030");
     assert.ok(search.r.text.includes("Fictional Alpha Cup 030"));assert.ok(!search.r.text.includes("Fictional Alpha Cup 001"));
     const foreign=await read(betaReader,"/dashboard/competitions");
     assert.ok(foreign.r.text.includes("Fictional Beta Cup Only"));assert.ok(!foreign.r.text.includes("Fictional Alpha Cup"));
   });
   await check("read-only scoped routes stay accessible, unrelated user cannot open their data",async()=>{
     for(const [url,heading] of readerRoutes){
       const r=await read(reader,url);
       assert.ok(r.headings.includes(heading),url+" missing "+heading);
       const unauthorized=await denied.request("GET",url);
       const d=new JSDOM(unauthorized.text).window.document;
       const hs=[...d.querySelectorAll("h1,h2")].map(x=>x.textContent?.trim());
       assert.ok(!hs.includes(heading),url+" unexpectedly rendered for denied user");
       assert.ok(!unauthorized.text.includes("Fictional Alpha Directory Person")&&!unauthorized.text.includes("Fictional Alpha Cup"));
     }
   });
   const {execFileSync}=await import("node:child_process");
   execFileSync("npx",["--no-install","playwright","install","--with-deps","chromium"],{stdio:"inherit"});
   const {chromium}=await import("playwright");
   const browser=await chromium.launch({headless:true,proxy:{server:"http://127.0.0.1:1",bypass:"127.0.0.1,localhost"}});
   const cookies=(c:TestClient)=>c.cookies().split("; ").filter(Boolean).map(v=>{const i=v.indexOf("=");return{name:v.slice(0,i),value:v.slice(i+1),url:base};});
   try{
    await check("real responsive signed-in People, Competitions, Events and Training read surfaces",async()=>{
      for(const width of [320,390,1440]){
       const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});
       await ctx.addCookies(cookies(reader));const p=await ctx.newPage();const errors:string[]=[];p.on("pageerror",e=>errors.push(e.name));
       for(const [url,heading] of readerRoutes.slice(0,4)){
        const start=performance.now();await p.goto(base+url,{waitUntil:"domcontentloaded"});
        await p.getByRole("heading",{name:heading,exact:true}).first().waitFor({timeout:120000});
        const ready=performance.now()-start;
        await p.waitForLoadState("load");
        assert.equal(await p.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)),0,url+" overflow "+width);
        assert.deepEqual(errors,[],url+" browser errors");
        console.log("MODULE BROWSER "+JSON.stringify({url,width,readyMs:Math.round(ready),overflow:0,pageErrors:0}));
       }
       await ctx.close();
      }
    });
   }finally{await browser.close();}
   assert.deepEqual(await recordSet(),original);
   console.log("MODULE HTTP ACCEPTANCE "+passed+"/4 grouped checks passed; synthetic read-only module/tenant/access/performance smoke; no live data/writes/providers.");
 }finally{await db.end();}
}
main().catch(e=>{console.error("MODULE QA FAILED after "+passed+" groups:",e instanceof Error?e.message:"unknown");process.exitCode=1;});
