/**
 * QA-only real HTTP access acceptance against a disposable local PG17 service.
 * No remote DB, providers, production credentials or real club records.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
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
    const roles = [
      { key: "viewer", tenant: alpha, perm: "sponsoring.view" },
      { key: "manager", tenant: alpha, perm: "sponsoring.manage" },
      { key: "admin", tenant: alpha, perm: null },
      { key: "beta-manager", tenant: beta, perm: "sponsoring.manage" },
    ];
    for (const r of roles) {
      await db.query('INSERT INTO "Role" ("id","key","name","tenantId","scope","isSystem","updatedAt") VALUES ($1,$2,$3,$4,\'TENANT\',$5,now())',
        [role(r.key), r.key === "admin" ? getTenantClubAdminRoleKey(alpha) : role(r.key), "Fictional " + r.key, r.tenant, r.key === "admin"]);
      if (r.perm) await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3',
        ["sce-acceptance-access-rp-" + r.key, role(r.key), r.perm]);
    }
    for (const [key, tenant, roleKey] of [
      ["viewer", alpha, "viewer"], ["manager", alpha, "manager"], ["admin", alpha, "admin"],
      ["denied", alpha, null], ["revocable", alpha, "viewer"], ["revocable-admin", alpha, "admin"],
      ["beta-manager", beta, "beta-manager"],
    ]) {
      await db.query('INSERT INTO "User" ("id","email","passwordHash","firstName","lastName","tenantId","updatedAt") VALUES ($1,$2,$3,\'Fictional\',$4,$5,now())', [user(key!), email(key!), hash, key, tenant]);
      await db.query('INSERT INTO "TenantMembership" ("id","tenantId","userId","isActive","updatedAt") VALUES ($1,$2,$3,true,now())', [user(key!) + "-membership", tenant, user(key!)]);
      if (roleKey) await db.query('INSERT INTO "UserRole" ("id","userId","roleId","tenantId") VALUES ($1,$2,$3,$4)', [user(key!) + "-role", user(key!), role(roleKey), tenant]);
    }
    for (const [id, tenant, name, status] of [[a, alpha, aName, "ACTIVE"], [archived, alpha, archiveName, "INACTIVE"], [b, beta, bName, "ACTIVE"]]) {
      await db.query('INSERT INTO "SponsorOrganisation" ("id","tenantId","name","status","updatedAt") VALUES ($1,$2,$3,$4::"SponsorOrganisationStatus",now())', [id, tenant, name, status]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
  console.log("Seeded exactly two fictional tenants, seven users and three sponsors in disposable database.");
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
  return { request, login };
}

type TestClient = ReturnType<typeof client>;
async function status(c: TestClient, method: string, p: string, expected: number, body?: unknown) {
  const r = await c.request(method, p, body);
  assert.equal(r.status, expected, method + " " + p + " status");
  return r;
}
async function assertList(c: TestClient, ids: string[]) {
  const r = await status(c, "GET", list, 200);
  assert.deepEqual(r.json().organisations.map((o: { id: string }) => o.id).sort(), [...ids].sort());
}
async function unchanged() {
  const r = await db.query('SELECT "id","name","status","infoboardVisible","websiteVisible" FROM "SponsorOrganisation" ORDER BY "id"');
  assert.deepEqual(r.rows, [
    {id:a,name:aName,status:"ACTIVE",infoboardVisible:null,websiteVisible:false},
    {id:archived,name:archiveName,status:"INACTIVE",infoboardVisible:null,websiteVisible:false},
    {id:b,name:bName,status:"ACTIVE",infoboardVisible:null,websiteVisible:false},
  ]);
}


/** Query counts are measured on the disposable PostgreSQL only. No EXPLAIN
 * writes, statement payloads, customer data, or live provider access. */
async function queryStats(){
  const r=await db.query("SELECT coalesce(sum(calls),0)::int AS n,coalesce(sum(total_exec_time),0)::float AS ms FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT LIKE '%pg_stat_statements%'");
  return {queries:r.rows[0].n,dbMs:r.rows[0].ms};
}
const stat=(values:number[])=>{const s=[...values].sort((a,b)=>a-b);return {n:s.length,median:Math.round(s[Math.floor((s.length-1)/2)]),p75:Math.round(s[Math.ceil(s.length*.75)-1]),worst:Math.round(s[s.length-1])}};
async function sample(c:TestClient,route:string){
  await db.query("SELECT pg_stat_statements_reset()");
  const t=performance.now();
  const r=await c.request("GET",route);
  const ms=performance.now()-t;
  assert.equal(r.status,200);
  assert.ok(!r.text.includes(bName));
  const q=await queryStats();
  return {ms,bytes:Buffer.byteLength(r.text),...q};
}
async function main(){
 await db.connect();
 try {
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_extension WHERE extname='pg_stat_statements'")).rows[0].n,1);
  await seed();
  const manager=client(),viewer=client();
  await manager.login("manager",alpha);await viewer.login("viewer",alpha);
  await status(manager,"GET",page,200);await status(manager,"GET",page+"/"+a,200);
  let baseline:Record<string,number>|null=null;
  const reports=[];
  for(const add of [0,250,998]){
   await db.query('DELETE FROM "SponsorOrganisation" WHERE "tenantId"=$1 AND "id" LIKE $2',[alpha,"sce-query-lab-%"]);
   if(add)await db.query("INSERT INTO \"SponsorOrganisation\" (\"id\",\"tenantId\",\"name\",\"status\",\"updatedAt\") SELECT 'sce-query-lab-' || i, $1, 'Fictional Query Sponsor ' || lpad(i::text,4,'0'), 'ACTIVE', now() FROM generate_series(1,$2::int) AS i",[alpha,add]);
   const report:Record<string,unknown>={tenantSponsors:add+2};
   const counts:Record<string,number>={};
   for(const [name,c,route] of [["manager-directory",manager,page],["manager-detail",manager,page+"/"+a],["viewer-directory",viewer,page],["viewer-detail",viewer,page+"/"+a]] as const){
    const samples=[];
    for(let i=0;i<5;i++)samples.push(await sample(c,route));
    const queries=stat(samples.map(v=>v.queries));
    counts[name]=queries.p75;
    report[name]={usefulHttpMs:stat(samples.map(v=>v.ms)),queryCalls:queries,databaseExecMs:stat(samples.map(v=>v.dbMs)),htmlBytes:stat(samples.map(v=>v.bytes))};
   }
   if(!baseline)baseline=counts;else for(const name of Object.keys(counts))assert.ok(counts[name]<=baseline[name]+2,"Query count grows with tenant size: "+name);
   console.log("QUERY LAB "+JSON.stringify(report));reports.push(report);
   if(add===250||add===998){
    await db.query("SELECT pg_stat_statements_reset()");
    const times=await Promise.all(Array.from({length:10},async()=>{
      const start=performance.now();const r=await manager.request("GET",page);
      assert.equal(r.status,200);assert.ok(!r.text.includes(bName));return performance.now()-start;
    }));
    console.log("CONCURRENT LAB "+JSON.stringify({tenantSponsors:add+2,concurrency:10,httpMs:stat(times),...await queryStats()}));
   }
  }
  console.log("QUERY SCALING PASS: bounded measured request query calls at 2, 252 and 1000 sponsors; synthetic loopback PostgreSQL/Next dev lab, not hosted performance rating.");
 }finally{
  await db.query('DELETE FROM "SponsorOrganisation" WHERE "tenantId"=$1 AND "id" LIKE $2',[alpha,"sce-query-lab-%"]);
  await unchanged();await db.end();
 }
}
main().catch(error=>{console.error("ISOLATED QUERY LAB BLOCKED:",error instanceof Error?error.message:"unknown");process.exitCode=1;});
