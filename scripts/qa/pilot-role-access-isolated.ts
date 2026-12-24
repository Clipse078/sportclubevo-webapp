/**
 * QA-only real HTTP role preset acceptance against disposable local PG17.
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

const rolesApi = "/api/tenant/roles";
const rolePage = "/dashboard/administration/roles/new";
async function snapshot() {
  const [roles, grants, assignments] = await Promise.all([
    db.query('SELECT "id","key","tenantId","name","isArchived" FROM "Role" ORDER BY "id"'),
    db.query('SELECT "roleId","permissionId" FROM "RolePermission" ORDER BY "roleId","permissionId"'),
    db.query('SELECT "id","userId","roleId","tenantId" FROM "UserRole" ORDER BY "id"'),
  ]);
  return {roles:roles.rows,grants:grants.rows,assignments:assignments.rows};
}
async function main() {
  await db.connect();
  try {
    await seed();
    // Migrations deploy schema; this disposable DB has no production permission catalog.
    // Seed the exact existing, tenant-grantable keys needed for the fixture only.
    for (const [key,module] of [["roles.view","ROLES"],["roles.manage","ROLES"],["roles.assign","ROLES"],["people.view","PEOPLE"],["people.manage","PEOPLE"],["teams.view","TEAMS"],["teams.manage","TEAMS"]]) {
      await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,$3::"PermissionModule",\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING',["qa-role-catalog-"+key,key,module]);
    }
    for (const key of ["roles.manage","people.view","people.manage","teams.view","teams.manage","sponsoring.view","sponsoring.manage"]) {
      await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3 ON CONFLICT ("roleId","permissionId") DO NOTHING',["qa-role-admin-"+key,role("admin"),key]);
    }
    for (const [id,k] of [["qa-viewer-role-management","viewer"],["qa-beta-role-management","beta-manager"]]) {
      const s=await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3 RETURNING "id"',[id,role(k),"roles.manage"]);
      assert.equal(s.rowCount,1,"roles.manage fixture permission exists");
    }
    const admin=client(),partial=client(),betaPartial=client(),denied=client(),anonymous=client();
    await admin.login("admin",alpha); await partial.login("viewer",alpha); await betaPartial.login("beta-manager",beta); await denied.login("denied",alpha);
    const original=await snapshot();
    await check("anonymous and non-role-manager cannot list or create roles",async()=>{
      await status(anonymous,"GET",rolesApi,401);
      await status(anonymous,"POST",rolesApi,401,{name:"Fictional forbidden",permissionKeys:["sponsoring.view"]});
      await status(denied,"GET",rolesApi,403);
      await status(denied,"POST",rolesApi,403,{name:"Fictional forbidden",permissionKeys:["sponsoring.view"]});
      const raw=await denied.request("GET",rolePage);
      assert.ok(!raw.text.includes('id="pilot-staff-heading"'),"Denied page exposed preset");
      assert.deepEqual(await snapshot(),original);
    });
    await check("delegator cannot elevate own authority or delegate absent sponsor-manage",async()=>{
      const r=await status(partial,"POST",rolesApi,403,{name:"Fictional unauthorized rights",permissionKeys:["sponsoring.manage","roles.assign"]});
      assert.equal(r.json().code,"DELEGATION_FORBIDDEN");
      assert.deepEqual(await snapshot(),original);
    });
    const {execFileSync}=await import("node:child_process");
    execFileSync("npx",["--no-install","playwright","install","--with-deps","chromium"],{stdio:"inherit"});
    const {chromium}=await import("playwright");
    const browser=await chromium.launch({headless:true,proxy:{server:"http://127.0.0.1:1",bypass:"127.0.0.1,localhost"}});
    const cookies=(c:TestClient)=>c.cookies().split("; ").filter(Boolean).map(v=>{const i=v.indexOf("=");return{name:v.slice(0,i),value:v.slice(i+1),url:base};});
    try {
      await check("signed-in admin can inspect preset at mobile and desktop without writing or granting",async()=>{
        for(const width of [320,390,1440]){
          const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});
          await ctx.addCookies(cookies(admin));
          const p=await ctx.newPage();const errors:string[]=[];p.on("pageerror",e=>errors.push(e.name));
          const start=performance.now();
          await p.goto(base+rolePage,{waitUntil:"domcontentloaded"});
          await p.getByRole("heading",{name:"Club Staff",exact:true}).waitFor({timeout:120000});
          const ready=performance.now()-start;
          await p.getByRole("button",{name:"Vorlage prüfen"}).click();
          await p.getByRole("button",{name:"Rolle erstellen",exact:true}).waitFor();
          assert.ok(await p.getByText("Die Rolle wird ohne Personenzuweisungen erstellt.",{exact:false}).isVisible());
          assert.equal(await p.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)),0);
          assert.deepEqual(errors,[]);
          console.log("PILOT ROLE BROWSER "+JSON.stringify({width,readyMs:Math.round(ready),overflow:0,pageErrors:0}));
          await ctx.close();
        }
        assert.deepEqual(await snapshot(),original);
      });
      await check("partial delegator only selects own view permission, explicit UI create has no assignments and is tenant-scoped",async()=>{
        const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce"});
        await ctx.addCookies(cookies(partial));
        const p=await ctx.newPage();await p.goto(base+rolePage,{waitUntil:"domcontentloaded"});
        await p.getByRole("heading",{name:"Club Staff",exact:true}).waitFor({timeout:120000});
        await p.getByRole("button",{name:"Vorlage prüfen"}).click();
        await p.getByRole("button",{name:"Rolle erstellen",exact:true}).waitFor();
        assert.deepEqual(await snapshot(),original,"review must not create a role");
        const response=p.waitForResponse(r=>r.url()===base+rolesApi&&r.request().method()==="POST",{timeout:120000});
        await p.getByRole("button",{name:"Rolle erstellen",exact:true}).click();
        const result=await response;assert.equal(result.status(),201);
        const payload=await result.json(),roleId=payload.role.id;
        assert.equal(payload.role.name,"Club Staff");
        assert.deepEqual(payload.role.permissionKeys,["sponsoring.view"]);
        const after=await snapshot();const created=after.roles.find(r=>r.id===roleId);
        assert.equal(created?.tenantId,alpha);assert.deepEqual(after.roles.filter(r=>r.id!==roleId),original.roles);
        assert.equal(after.grants.filter(g=>g.roleId===roleId).length,1);
        assert.deepEqual(after.grants.filter(g=>g.roleId!==roleId),original.grants);
        assert.deepEqual(after.assignments,original.assignments);
        const alphaList=(await status(partial,"GET",rolesApi,200)).json();
        const betaList=(await status(betaPartial,"GET",rolesApi,200)).json();
        assert.ok(alphaList.roles.some((r:{id:string})=>r.id===roleId));assert.ok(!betaList.roles.some((r:{id:string})=>r.id===roleId));
        await ctx.close();
      });
    } finally {await browser.close();}
    console.log("PILOT ROLE ACCEPTANCE "+passed+"/4 scenarios passed; only one explicit unassigned fictional role created in disposable local PostgreSQL; no live grants or providers.");
  } finally {await db.end();}
}
main().catch(e=>{console.error("PILOT ROLE ACCEPTANCE FAILED after "+passed+" cases:",e instanceof Error?e.message:"unknown");process.exitCode=1;});
