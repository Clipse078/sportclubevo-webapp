/**
 * QA-only real HTTP development release acceptance against disposable local PG17.
 * No remote DB, providers, production credentials or real club records.
 */
import assert from "node:assert/strict";
import { Client } from "pg";
import { chromium } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { createCookieJar } from "@/lib/acceptance/security-smoke/http-client";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";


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

const api = "/api/meetings/qa-meet-alpha/agenda";
const a1="qa-ag-a1",a2="qa-ag-a2",b1="qa-ag-b1",b2="qa-ag-b2",c1="qa-ag-c1",c2="qa-ag-c2";
async function seed() {
  assert.equal((await db.query('SELECT count(*)::int n FROM "Tenant"')).rows[0].n,0);
  const hash=await hashPassword(password);
  for(const [tenant,label] of [[alpha,"Alpha"],[beta,"Beta"]]){
    await db.query('INSERT INTO "Tenant" ("id","key","name","status","countryCode","sportCategory","locale","timezone","currency","websiteEnabled","approvedDataOnly","updatedAt") VALUES ($1,$1,$2,\'ACTIVE\',\'CH\',\'FOOTBALL\',\'de-CH\',\'Europe/Zurich\',\'CHF\',false,true,now())',[tenant,"Fictional "+label]);
  }
  for(const [key,mod] of [["meetings.view","MEETINGS"],["meetings.manage","MEETINGS"]]){
    await db.query('INSERT INTO "Permission" ("id","key","name","module","scope","grantableByAdmin","updatedAt") VALUES ($1,$2,$2,$3::"PermissionModule",\'TENANT\',true,now()) ON CONFLICT ("key") DO NOTHING',["qa-dev-perm-"+key,key,mod]);
  }
  for(const [key,tenant,allowed,manage] of [["viewer",alpha,true,false],["manager",alpha,true,true],["denied",alpha,false,false],["beta",beta,true,true]] as const){
    await db.query('INSERT INTO "Role" ("id","key","name","tenantId","scope","canAccessVereinsleitung","updatedAt") VALUES ($1,$1,$2,$3,\'TENANT\',$4,now())',[role(key),"Fictional "+key,tenant,allowed]);
    for(const perm of allowed?manage?["meetings.view","meetings.manage"]:["meetings.view"]:[]){
      await db.query('INSERT INTO "RolePermission" ("id","roleId","permissionId") SELECT $1,$2,"id" FROM "Permission" WHERE "key"=$3',[role(key)+"-"+perm,role(key),perm]);
    }
    await db.query('INSERT INTO "User" ("id","email","passwordHash","firstName","lastName","tenantId","updatedAt") VALUES ($1,$2,$3,\'Fictional\',$4,$5,now())',[user(key),email(key),hash,key,tenant]);
    await db.query('INSERT INTO "TenantMembership" ("id","tenantId","userId","isActive","updatedAt") VALUES ($1,$2,$3,true,now())',[user(key)+"-membership",tenant,user(key)]);
    await db.query('INSERT INTO "UserRole" ("id","userId","roleId","tenantId") VALUES ($1,$2,$3,$4)',[user(key)+"-assignment",user(key),role(key),tenant]);
  }

  for (const [id,tenant,title,stage,owner] of [["qa-meet-alpha",alpha,"Fictional Alpha Meeting","PLANNED","manager"],["qa-meet-beta",beta,"Fictional Beta Meeting","PLANNED","beta"],["qa-meet-closed",alpha,"Fictional Closed Meeting","COMPLETED","manager"]]) {
    await db.query(`INSERT INTO "Meeting" ("id","tenantId","slug","title","meetingDate","status","plannedDurationMin","location","createdByUserId","updatedAt") VALUES ($1,$2,$1,$3,'2030-01-01T18:00:00Z',$4::"MeetingStatus",90,'Fictional room',$5,now())`,[id,tenant,title,stage,user(owner)]);
  }
  for(const [id,meeting,title,idx] of [[a1,"qa-meet-alpha","Fictional A1",0],[a2,"qa-meet-alpha","Fictional A2",1],[b1,"qa-meet-beta","Fictional B1",0],[b2,"qa-meet-beta","Fictional B2",1],[c1,"qa-meet-closed","Fictional C1",0],[c2,"qa-meet-closed","Fictional C2",1]]) {
    await db.query(`INSERT INTO "MeetingAgendaItem" ("id","meetingId","title","notes","durationMin","orderIndex","status","updatedAt") VALUES ($1,$2,$3,'Original note',10,$4,'OPEN',now())`,[id,meeting,title,idx]);
  }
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




async function order(c: TestClient, p: string, ids: string[]) {
  const r=await status(c,"GET",p,200);assert.deepEqual(r.json().items.map((item:{id:string})=>item.id),ids);
}
async function main(){
  await db.connect();
  try {
    assert.equal((await db.query("SELECT current_database()")).rows[0].current_database,expectedDb);
    await seed();
    const manager=client(),viewer=client(),other=client(),denied=client(),anon=client();
    await manager.login("manager",alpha);await viewer.login("viewer",alpha);await other.login("beta",beta);await denied.login("denied",alpha);
    const reorder={before:[a1,a2],after:[a2,a1]};
    await status(anon,"GET",api,401);await status(anon,"PATCH",api,401,reorder);
    await order(viewer,api,[a1,a2]);await status(viewer,"PATCH",api,403,reorder);
    await status(other,"GET",api,404);await status(other,"PATCH",api,404,reorder);
    await status(denied,"GET",api,403);await status(denied,"PATCH",api,403,reorder);
    await status(manager,"PATCH",api,400,{before:[a1,a2],after:[a1,a1]});
    await status(manager,"PATCH",api,409,{before:[a1,b1],after:[b1,a1]});
    await status(manager,"PATCH","/api/meetings/qa-meet-closed/agenda",409,{before:[c1,c2],after:[c2,c1]});
    await status(manager,"PATCH",api,200,reorder);await order(manager,api,[a2,a1]);
    await status(manager,"PATCH",api,409,reorder);await order(other,"/api/meetings/qa-meet-beta/agenda",[b1,b2]);
    await order(manager,"/api/meetings/qa-meet-closed/agenda",[c1,c2]);
    console.log("PASS authenticated agenda reads, write-only manager permission, cross-tenant 404, invalid/stale permutation, historically closed lock, correct persisted order");
    const notesApi=api+"/"+a1;
    await status(manager,"PATCH",notesApi,200,{notes:"Fictional revised note",expectedNotes:"Original note"});
    await status(manager,"PATCH",notesApi,409,{notes:"Fictional stale edit",expectedNotes:"Original note"});
    await status(viewer,"PATCH",notesApi,403,{notes:"Denied",expectedNotes:"Fictional revised note"});
    await status(other,"PATCH",notesApi,404,{notes:"Denied",expectedNotes:"Fictional revised note"});
    assert.equal((await db.query('SELECT notes FROM "MeetingAgendaItem" WHERE id=$1',[a1])).rows[0].notes,"Fictional revised note");
    console.log("PASS real notes save, stale-edit conflict, authorization denial");
    const browser=await chromium.launch({headless:true});
    try {
      const c=await browser.newContext({viewport:{width:1440,height:900}});
      await c.addCookies(manager.cookies().split(/;\s*/).filter(Boolean).map(pair=>{const i=pair.indexOf("=");return {name:pair.slice(0,i),value:pair.slice(i+1),url:base}}));
      const page=await c.newPage();
      const start=Date.now();
      await page.goto(base+"/vereinsleitung/meetings/qa-meet-alpha",{waitUntil:"domcontentloaded"});
      await page.getByTestId("meeting-workspace-section-nav").waitFor({timeout:45000});
      console.log("Authenticated desktop meeting workspace visible in "+(Date.now()-start)+" ms (local disposable runner, not hosted latency)");
      await page.getByTestId("meeting-workspace-tab-beschluesse").click();
      await page.getByTestId("meeting-workspace-section-beschluesse").waitFor({state:"visible"});
      await page.getByTestId("meeting-workspace-section-traktanden").waitFor({state:"hidden"});
      await page.getByTestId("meeting-workspace-tab-traktanden").click();
      await page.getByTestId("meeting-workspace-section-traktanden").waitFor({state:"visible"});
      for(const width of [320,390]) {
        await page.setViewportSize({width,height:850});
        const select=page.getByLabel("Sitzungsbereich",{exact:true});
        await select.selectOption("teilnehmer");await page.getByTestId("meeting-workspace-section-teilnehmer").waitFor({state:"visible"});
        await select.selectOption("traktanden");await page.getByTestId("meeting-workspace-section-traktanden").waitFor({state:"visible"});
        const nav=await page.getByTestId("meeting-workspace-section-nav").boundingBox();assert.ok(nav&&nav.x>=-1&&nav.x+nav.width<=width+1,"Meeting section navigation must fit at "+width+"px");
        console.log("PASS responsive section navigation at "+width+"px");
      }
      await page.setViewportSize({width:1440,height:900});
      await page.getByTestId("meeting-primary-action").click();
      await page.getByTestId("meeting-sitzungsmodus-focus-root").waitFor({timeout:30000});
      await page.getByTestId("meeting-sitzungsmodus-exit-focus").click();
      await page.getByTestId("meeting-workspace-section-nav").waitFor();
      console.log("PASS real browser: three-area navigation, protocol grouping and lazy guided focus enter/exit");
    } finally {await browser.close();}
    assert.equal((await db.query('SELECT count(*)::int n FROM "Meeting"')).rows[0].n,3);
    assert.equal((await db.query('SELECT count(*)::int n FROM "MeetingAgendaItem"')).rows[0].n,6);
    console.log("PASS fictional meeting/agenda integrity; no remote databases, real recipients or provider credentials");
  } finally {await db.end();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
