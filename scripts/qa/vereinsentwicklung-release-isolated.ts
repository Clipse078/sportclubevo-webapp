/**
 * QA-only real HTTP development release acceptance against disposable local PG17.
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

const password = "Fictional-local-QA-" + "not-usable-externally";
const user = (key: string) => "qa-dev-user-" + key;
const email = (key: string) => key + "@example.invalid";
const role = (key: string) => "qa-dev-role-" + key;
const api = "/api/club-development/strategy-overview";
const page = "/vereinsleitung/club-entwicklung";
const taskApi = "/api/club-development/targets/qa-goal-a/tasks";
async function seed() {
  assert.equal((await db.query('SELECT count(*)::int n FROM "Tenant"')).rows[0].n,0);
  const hash=await hashPassword(password);
  for(const [tenant,label] of [[alpha,"Alpha"],[beta,"Beta"]]){
    await db.query('INSERT INTO "Tenant" ("id","key","name","status","countryCode","sportCategory","locale","timezone","currency","websiteEnabled","approvedDataOnly","updatedAt") VALUES ($1,$1,$2,\'ACTIVE\',\'CH\',\'FOOTBALL\',\'de-CH\',\'Europe/Zurich\',\'CHF\',false,true,now())',[tenant,"Fictional "+label]);
  }
  for(const [key,mod] of [["targets.view","TARGETS"],["targets.manage","TARGETS"],["tasks.view","TASKS"],["tasks.manage","TASKS"]]){
    await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,$3::"PermissionModule",\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING',["qa-dev-perm-"+key,key,mod]);
  }
  for(const [key,tenant,allowed,manage] of [["viewer",alpha,true,false],["manager",alpha,true,true],["denied",alpha,false,false],["beta",beta,true,true]] as const){
    await db.query('INSERT INTO "Role" ("id","key","name","tenantId","scope","canAccessVereinsleitung","updatedAt") VALUES ($1,$1,$2,$3,\'TENANT\',$4,now())',[role(key),"Fictional "+key,tenant,allowed]);
    for(const perm of allowed?manage?["targets.view","targets.manage","tasks.view","tasks.manage"]:["targets.view","tasks.view"]:[]){
      await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3',[role(key)+"-"+perm,role(key),perm]);
    }
    await db.query('INSERT INTO "User" ("id","email","passwordHash","firstName","lastName","tenantId","updatedAt") VALUES ($1,$2,$3,\'Fictional\',$4,$5,now())',[user(key),email(key),hash,key,tenant]);
    await db.query('INSERT INTO "TenantMembership" ("id","tenantId","userId","isActive","updatedAt") VALUES ($1,$2,$3,true,now())',[user(key)+"-membership",tenant,user(key)]);
    await db.query('INSERT INTO "UserRole" ("id","userId","roleId","tenantId") VALUES ($1,$2,$3,$4)',[user(key)+"-assignment",user(key),role(key),tenant]);
  }
  for(const [id,tenant,title] of [["qa-strategy-a",alpha,"Fictional Alpha Strategy A"],["qa-strategy-b",alpha,"Fictional Alpha Strategy B"],["qa-strategy-c",beta,"Fictional Beta Strategy C"]]){
    await db.query('INSERT INTO "ClubStrategy" ("id","tenantId","title","updatedAt") VALUES ($1,$2,$3,now())',[id,tenant,title]);
  }
  for(const [id,tenant,title,strategy] of [["qa-goal-a",alpha,"Fictional Alpha Goal A","qa-strategy-a"],["qa-goal-b",alpha,"Fictional Alpha Goal B","qa-strategy-a"],["qa-goal-c",beta,"Fictional Beta Goal C","qa-strategy-c"]]){
    await db.query('INSERT INTO "Target" ("id","tenantId","title","updatedAt") VALUES ($1,$2,$3,now())',[id,tenant,title]);
    await db.query('INSERT INTO "ClubStrategyFocusTarget" ("id","tenantId","clubStrategyId","targetId") VALUES ($1,$2,$3,$4)',[id+"-link",tenant,strategy,id]);
  }
  for(const id of ["qa-task-a","qa-task-b"]){
    await db.query('INSERT INTO "Task" ("id","tenantId","title","contextType","contextId","updatedAt") VALUES ($1,$2,$1,\'TARGET\',\'qa-goal-a\',now())',[id,alpha]);
  }
  console.log("Seeded pre-migration fictional tenant records, targets, strategy links and tasks");
}
async function counts(){
  const tables=["Tenant","ClubStrategy","Target","ClubStrategyFocusTarget","Task","RolePermission","UserRole"];
  return Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.query('SELECT count(*)::int n FROM "'+table+'"')).rows[0].n])));
}
async function verify(){
  const c=await counts();
  assert.equal(c.Tenant,2);assert.equal(c.ClubStrategy,3);assert.equal(c.Target,3);assert.equal(c.ClubStrategyFocusTarget,3);assert.equal(c.Task,2);
  assert.equal((await db.query('SELECT count(*)::int n FROM "ClubStrategy" WHERE lifecycle IS NOT NULL')).rows[0].n,0);
  assert.equal((await db.query('SELECT count(*)::int n FROM "DevelopmentOrder"')).rows[0].n,0);
  assert.deepEqual((await db.query('SELECT "targetId","clubStrategyId" FROM "ClubStrategyFocusTarget" ORDER BY "targetId"')).rows,[{targetId:"qa-goal-a",clubStrategyId:"qa-strategy-a"},{targetId:"qa-goal-b",clubStrategyId:"qa-strategy-a"},{targetId:"qa-goal-c",clubStrategyId:"qa-strategy-c"}]);
  console.log("PASS additive migration preserves existing strategy, goal, task and link counts; existing lifecycle remains unset");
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



async function main(){
 await db.connect();
 try{
  if(process.argv[2]==="seed"){await seed();return;}
  if(process.argv[2]==="verify"){await verify();return;}
  await verify();
  const before=await counts();
  const manager=client(),viewer=client(),other=client(),denied=client();
  await manager.login("manager",alpha);await viewer.login("viewer",alpha);await other.login("beta",beta);await denied.login("denied",alpha);
  await status(client(),"GET",api,401);
  await status(denied,"GET",api,403);
  const alphaTargets=(await status(manager,"GET",api,200)).json().targets.map((x:any)=>x.id).sort();
  assert.deepEqual(alphaTargets,["qa-goal-a","qa-goal-b"]);
  assert.deepEqual((await status(other,"GET",api,200)).json().targets.map((x:any)=>x.id),["qa-goal-c"]);
  const reorder={scope:"root",before:["qa-strategy-a","qa-strategy-b"],orderedIds:["qa-strategy-b","qa-strategy-a"]};
  await status(viewer,"PUT",api,403,reorder);
  await status(other,"PUT",api,409,reorder);
  await status(other,"PATCH",api,404,{id:"qa-strategy-a",before:null,next:"Aktiv"});
  await status(manager,"PUT",api,204,reorder);
  await status(manager,"PUT",api,409,reorder);
  await status(manager,"PATCH",api,204,{id:"qa-strategy-a",before:null,next:"Aktiv"});
  await status(manager,"PATCH",api,409,{id:"qa-strategy-a",before:null,next:"Pausiert"});
  assert.deepEqual((await db.query('SELECT ids FROM "DevelopmentOrder" WHERE "tenantId"=$1 AND scope=\'root\'',[alpha])).rows[0].ids,reorder.orderedIds);
  assert.equal((await db.query('SELECT lifecycle FROM "ClubStrategy" WHERE id=\'qa-strategy-a\'')).rows[0].lifecycle,"Aktiv");
  assert.equal((await db.query('SELECT lifecycle FROM "ClubStrategy" WHERE id=\'qa-strategy-c\'')).rows[0].lifecycle,null);
  const tasks=(await status(manager,"GET",taskApi,200)).json().tasks.map((x:any)=>x.id);
  assert.deepEqual([...tasks].sort(),["qa-task-a","qa-task-b"]);
  await status(viewer,"PUT",taskApi,403,{before:tasks,orderedIds:[...tasks].reverse()});
  await status(other,"GET",taskApi,403);
  await status(manager,"PUT",taskApi,200,{before:tasks,orderedIds:[...tasks].reverse()});
  assert.deepEqual((await status(manager,"GET",taskApi,200)).json().tasks.map((x:any)=>x.id),[...tasks].reverse());
  assert.ok((await db.query('SELECT count(*)::int n FROM "AuditLog" WHERE "tenantId"=$1 AND action IN (\'ORDER_CHANGED\',\'STATUS_CHANGED\')',[alpha])).rows[0].n>=5);
  const html=await status(manager,"GET",page,200);
  const dom=new JSDOM(html.text);
  assert.ok(dom.window.document.body.textContent?.includes("Fictional Alpha Strategy A"));
  assert.ok(!dom.window.document.body.textContent?.includes("Fictional Beta Strategy C"));
  assert.deepEqual(await counts(),before);
  console.log("PASS signed-in role matrix, tenant isolation, stale and foreign writes, durable strategy lifecycle/root/task ranking, audit history and unchanged linked records");
 } finally{await db.end();}
}
main().catch(e=>{console.error("VEREINSENTWICKLUNG ACCEPTANCE FAILED",e);process.exitCode=1;});
