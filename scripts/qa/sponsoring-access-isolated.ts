/**
 * QA-only real HTTP access acceptance against a disposable local PG17 service.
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
async function assertList(c: TestClient, ids: string[]) {
  const r = await status(c, "GET", list, 200);
  assert.deepEqual(r.json().organisations.map((o: { id: string }) => o.id).sort(), [...ids].sort());
}
async function html(c: TestClient, p: string) {
  const r = await status(c, "GET", p, 200);
  // Inspect server-rendered markup, never execute serialized scripts or load externals.
  const doc = new JSDOM(r.text).window.document;
  return { r, doc, text: Array.from(doc.querySelectorAll("main")).map(e => e.textContent ?? "").join(" ") };
}
const ownHeading = (doc: Document, name: string) => Array.from(doc.querySelectorAll("h1")).some(h => h.textContent?.trim() === name);
const button = (doc: Document, label: string) => Array.from(doc.querySelectorAll("button")).some(e => e.textContent?.trim() === label);
// React streams a Suspense fallback with the same anchor ID before the definitive panel.
// The final accessible section alone carries aria-labelledby; do not test the loading placeholder.
function completedCommunicationPanel(doc: Document) {
  const panels = doc.querySelectorAll('section#context-email-history[aria-labelledby="context-email-history-heading"]');
  assert.equal(panels.length, 1, "Expected exactly one completed communication region in streamed SSR");
  return panels[0];
}
function assertRedirectOrNotFound(r: Awaited<ReturnType<TestClient["request"]>>, target: string | null) {
  if (target) {
    if ([301,302,303,307,308].includes(r.status)) {
      assert.equal(new URL(r.headers.get("location") ?? "", base).pathname, target);
    } else {
      assert.equal(r.status, 200, "Expected redirect response");
      assert.ok(r.text.includes("NEXT_REDIRECT") && r.text.includes(target), "Missing streamed redirect");
    }
  } else {
    assert.ok(r.status === 404 || (r.status === 200 && r.text.includes("NEXT_HTTP_ERROR_FALLBACK;404")), "Expected not-found response");
  }
  for (const name of [aName, archiveName, bName]) assert.ok(!r.text.includes(name), "Denied page disclosed sponsor data");
}
async function unchanged() {
  const r = await db.query('SELECT "id","name","status","infoboardVisible","websiteVisible" FROM "SponsorOrganisation" ORDER BY "id"');
  assert.deepEqual(r.rows, [
    {id:a,name:aName,status:"ACTIVE",infoboardVisible:null,websiteVisible:false},
    {id:archived,name:archiveName,status:"INACTIVE",infoboardVisible:null,websiteVisible:false},
    {id:b,name:bName,status:"ACTIVE",infoboardVisible:null,websiteVisible:false},
  ]);
}


/** Browser lab: exact candidate, disposable fixture database, locally compiled
 * production-mode local server, not hosted field Web Vitals or a score. */
async function browserLab(manager: TestClient, viewer: TestClient) {
  const { execFileSync } = await import("node:child_process");
  execFileSync("npx", ["--no-install", "playwright", "install", "--with-deps", "chromium"], { stdio: "inherit" });
  const { chromium } = await import("playwright");
  await db.query("INSERT INTO \"SponsorOrganisation\" (\"id\",\"tenantId\",\"name\",\"status\",\"updatedAt\") SELECT 'sce-acceptance-scale-' || i, $1, 'Fictional Scale Sponsor ' || lpad(i::text, 4, '0'), 'ACTIVE', now() FROM generate_series(1, 250) AS i", [alpha]);
  const scale = await db.query('SELECT count(*)::int AS n FROM "SponsorOrganisation" WHERE "tenantId"=$1',[alpha]);
  assert.equal(scale.rows[0].n,252);
  const browser = await chromium.launch({headless:true,proxy:{server:"http://127.0.0.1:1",bypass:"127.0.0.1,localhost"}});
  const stats=(values:number[])=>{
    const x=[...values].sort((a,b)=>a-b);
    return {n:x.length,median:Math.round(x[Math.floor((x.length-1)/2)]),p75:Math.round(x[Math.ceil(x.length*0.75)-1]),worst:Math.round(x[x.length-1])};
  };
  const authCookies=(c:TestClient)=>c.cookies().split("; ").filter(Boolean).map(v=>{
    const i=v.indexOf("=");
    return {name:v.slice(0,i),value:v.slice(i+1),url:base};
  });
  const failures:string[]=[];
  try {
    for (const width of [320,390,1440,3440]) {
      const ctx=await browser.newContext({ viewport:{width,height:width<500?844:900}, deviceScaleFactor:1, hasTouch:width<500, isMobile:width<500, reducedMotion:"reduce" });
      // No interception: Chromium HTTP cache stays enabled. The browser proxy blocks all non-loopback destinations.
      await ctx.addCookies(authCookies(manager));
      await ctx.addInitScript(()=>{
        const metric={lcp:0,cls:0,long:0,event:0};
        Object.defineProperty(window,"__sceLab",{value:metric});
        for (const type of ["largest-contentful-paint","layout-shift","longtask","event"]) {
          try { new PerformanceObserver(list=>{
            for(const entry of list.getEntries()) {
              const e=entry as PerformanceEntry & {value?:number;hadRecentInput?:boolean;interactionId?:number};
              if(type==="largest-contentful-paint") metric.lcp=Math.max(metric.lcp,e.startTime);
              if(type==="layout-shift"&&!e.hadRecentInput) metric.cls+=e.value??0;
              if(type==="longtask") metric.long=Math.max(metric.long,e.duration);
              if(type==="event"&&e.interactionId) metric.event=Math.max(metric.event,e.duration);
            }
          }).observe({type,buffered:true,...(type==="event"?{durationThreshold:16}:{})}); } catch {}
        }
      });
      const p=await ctx.newPage();
      const errors:string[]=[];
      p.on("pageerror",e=>errors.push(e.name));
      const cdp=await ctx.newCDPSession(p);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled",{cacheDisabled:false});
      if(width===390) {
        await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:100,downloadThroughput:200000,uploadThroughput:100000});
        await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});
      }
      const entry:number[]=[],lcp:number[]=[],ttfb:number[]=[],transfer:number[]=[],nav:number[]=[],cls:number[]=[],overflow:number[]=[];
      for(let i=0;i<6;i++){
        const started=performance.now();
        await p.goto(base+page,{waitUntil:"domcontentloaded",timeout:120000});
        await p.getByRole("heading",{name:"Sponsoring",exact:true}).waitFor({timeout:120000});
        const dest=p.locator('a[href="'+page+"/"+a+'"]').first();
        await dest.waitFor({timeout:120000});
        const useful=performance.now()-started;
        await p.waitForLoadState("load",{timeout:120000});
        await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const data=await p.evaluate(()=>{
          const m=(window as unknown as {__sceLab:{lcp:number;cls:number;long:number;event:number}}).__sceLab;
          const n=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
          const bytes=[...performance.getEntriesByType("resource"),n].reduce((sum,e)=>sum+((e as PerformanceResourceTiming).transferSize??0),0);
          return {lcp:m.lcp,cls:m.cls,ttfb:n.responseStart,bytes,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
        });
        if(i===0)console.log("BROWSER FRESH "+width+" "+JSON.stringify({useful:Math.round(useful),...data}));
        else {entry.push(useful);lcp.push(data.lcp);ttfb.push(data.ttfb);transfer.push(data.bytes);cls.push(data.cls);overflow.push(data.overflow);}
        const startNav=performance.now();
        if(width<500) await dest.tap(); else if(i===1){await dest.focus();await dest.press("Enter");} else await dest.click();
        await p.getByRole("heading",{name:aName,exact:true}).waitFor({timeout:120000});
        const elapsed=performance.now()-startNav;
        if(i>0)nav.push(elapsed);
        assert.equal(await p.getByRole("heading",{name:bName,exact:true}).count(),0);
      }
      await p.goto(base+page,{waitUntil:"domcontentloaded",timeout:120000});
      await p.getByRole("heading",{name:"Sponsoring",exact:true}).waitFor({timeout:120000});
      const scrollInfo=await p.evaluate(String.raw`(async () => {
        const candidates=[document.scrollingElement,...document.querySelectorAll("main,main *")].filter(e=>!!e && e.scrollHeight>e.clientHeight+24 && (e===document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)));
        const el=candidates.sort((a,b)=>(b.scrollHeight-b.clientHeight)-(a.scrollHeight-a.clientHeight))[0];
        if(!el)return {scrollable:false,p95Frame:null,worstFrame:null,maxLongTask:null};
        const frames=[]; const start=performance.now(); let prev=start;
        await new Promise(resolve=>{
          function tick(now){
            frames.push(now-prev);prev=now;
            const pct=Math.min(1,(now-start)/5000);
            el.scrollTop=(el.scrollHeight-el.clientHeight)*(pct<0.5?pct*2:(1-pct)*2);
            if(pct<1)requestAnimationFrame(tick);else resolve();
          }requestAnimationFrame(tick);
        });
        frames.sort((a,b)=>a-b);
        return {scrollable:true,p95Frame:frames[Math.ceil(frames.length*.95)-1],worstFrame:frames[frames.length-1],maxLongTask:window.__sceLab.long};
      })()`);
      console.log("BROWSER LAB "+width+" "+JSON.stringify({profile:width===390?"4x CPU/100ms latency/1.6Mbps":"unthrottled",entry:stats(entry),lcp:stats(lcp),ttfb:stats(ttfb),transferBytes:stats(transfer),navigation:stats(nav),maxCls:Math.max(...cls),maxHorizontalOverflow:Math.max(...overflow),scroll:scrollInfo,pageErrors:errors.length}));
      if(errors.length)failures.push(width+": "+errors.length+" uncaught page errors");
      if(Math.max(...overflow)>1)failures.push(width+": document horizontal overflow");
      await ctx.close();
    }
    // Actual hydrated read-only controls, using an already authenticated
    // synthetic reader; no additional credentials or role grants.
    const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    await ctx.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await ctx.addCookies(authCookies(viewer));
    const p=await ctx.newPage();
    await p.goto(base+page,{waitUntil:"load",timeout:120000});
    const directory=p.getByRole("region",{name:"Sponsorenverzeichnis"});
    const rows=directory.getByRole("listitem");
    const search=directory.getByRole("searchbox");
    await directory.getByText("24 von 251 Sponsoren angezeigt",{exact:true}).waitFor({timeout:30000});
    assert.equal(await rows.count(),24);
    const more=directory.getByRole("button",{name:"Weitere Sponsoren anzeigen"});
    await more.click();
    await directory.getByText("48 von 251 Sponsoren angezeigt",{exact:true}).waitFor({timeout:30000});
    assert.equal(await rows.count(),48);
    await search.fill("Fictional Scale Sponsor 0250");
    await directory.getByRole("link",{name:/Fictional Scale Sponsor 0250/}).waitFor({timeout:30000});
    assert.equal(await rows.count(),1);
    assert.equal(await directory.getByRole("link",{name:/Fictional Beta Only Sponsor/}).count(),0);
    await search.fill("");
    await directory.getByText("24 von 251 Sponsoren angezeigt",{exact:true}).waitFor({timeout:30000});
    assert.equal(await rows.count(),24);
    await directory.getByRole("combobox",{name:"Sponsoren filtern"}).selectOption("inactive");
    await directory.getByRole("link",{name:/Fictional Alpha Archived Sponsor/}).waitFor({timeout:30000});
    assert.equal(await rows.count(),1);
    await directory.getByRole("button",{name:"Filter zurücksetzen"}).click();
    await directory.getByText("24 von 251 Sponsoren angezeigt",{exact:true}).waitFor({timeout:30000});
    assert.equal(await rows.count(),24);
    console.log("BROWSER DIRECTORY PAGING: initial 24, load more 48, full-directory search, archive and reset passed.");
    await p.goto(base+page+"/"+a,{waitUntil:"domcontentloaded",timeout:120000});
    await p.getByRole("heading",{name:aName,exact:true}).waitFor({timeout:120000});
    assert.equal(await p.getByRole("button",{name:"Archivieren",exact:true}).count(),0);
    assert.ok(await p.getByRole("switch",{name:"Website",exact:true}).isDisabled());
    assert.ok(await p.getByRole("switch",{name:"Infoboard",exact:true}).isDisabled());
    await ctx.close();
    console.log("BROWSER LAB ACCESS: hydrated reader controls remain disabled; 252 Alpha sponsors / 1 Beta; no real records or providers.");
  } finally {
    await browser.close();
    const removed=await db.query('DELETE FROM "SponsorOrganisation" WHERE "tenantId"=$1 AND "id" LIKE $2',[alpha,"sce-acceptance-scale-%"]);
    assert.equal(removed.rowCount,250);
    await unchanged();
  }
  assert.deepEqual(failures,[],"Browser functional/layout regressions");
}

async function main() {
  await db.connect();
  try {
    await seed();
    const anonymous=client(), viewer=client(), manager=client(), admin=client(), denied=client(), revocable=client(), revokedAdmin=client(), betaManager=client(), commReader=client(), commManager=client(), inboxOnly=client();
    for (const [c,key,t] of [[viewer,"viewer",alpha],[manager,"manager",alpha],[admin,"admin",alpha],[denied,"denied",alpha],[revocable,"revocable",alpha],[revokedAdmin,"revocable-admin",alpha],[betaManager,"beta-manager",beta],[commReader,"comm-reader",alpha],[commManager,"comm-manager",alpha],[inboxOnly,"inbox-only",alpha]] as const)
      await c.login(key,t);
    await check("anonymous list, detail and write rejected", async () => {
      await status(anonymous,"GET",list,401);
      await status(anonymous,"GET",path(a),401);
      await status(anonymous,"POST",list,401,{name:"Fictional unauthorized"});
      await status(anonymous,"PATCH",path(a),401,{name:"Fictional unauthorized"});
      await status(anonymous,"DELETE",path(archived),401,{confirmation:archiveName});
      assertRedirectOrNotFound(await anonymous.request("GET",page),"/login");
    });
    await check("reader sees own tenant only; cross-tenant detail is 404", async () => {
      await assertList(viewer,[a,archived]);
      assert.equal((await status(viewer,"GET",path(a),200)).json().organisation.name,aName);
      await status(viewer,"GET",path(b),404);
    });
    await check("reader cannot create, rename, archive, publish or delete", async () => {
      await status(viewer,"POST",list,403,{name:"Fictional forbidden"});
      await status(viewer,"PATCH",path(a),403,{name:"Fictional forbidden"});
      await status(viewer,"PATCH",path(a),403,{status:"INACTIVE",expectedStatus:"ACTIVE"});
      await status(viewer,"PATCH",path(a),403,{channel:"website",visible:true,expected:false});
      await status(viewer,"DELETE",path(archived),403,{confirmation:archiveName});
    });
    await check("reader actual SSR directory/detail show data without manager controls", async () => {
      const directory=await html(viewer,page);
      assert.ok(ownHeading(directory.doc,"Sponsoring"));
      assert.ok(directory.text.includes(aName) && !directory.text.includes(bName));
      assert.ok(!directory.doc.querySelector('a[href="/dashboard/sponsoring/new"]'));
      assert.ok(!directory.text.includes("Abrechnung & Jahresplanung"));
      const detail=await html(viewer,page+"/"+a);
      assert.ok(ownHeading(detail.doc,aName));
      assert.ok(!button(detail.doc,"Stammdaten bearbeiten"));
      assert.ok(!button(detail.doc,"Archivieren"));
      assert.ok(!detail.doc.querySelector("#sponsor-engagements"));
      for(const channel of ["Website","Infoboard"]) {
        const toggle=detail.doc.querySelector('[role="switch"][aria-label="'+channel+'"]');
        assert.ok(toggle?.hasAttribute("disabled"),"Read-only publication switch must be disabled: "+channel);
      }
      assertRedirectOrNotFound(await viewer.request("GET",page+"/new"),page);
      assertRedirectOrNotFound(await viewer.request("GET",page+"/"+b),null);
    });
    await check("unprivileged active member denied via API and direct page", async () => {
      await status(denied,"GET",list,403);
      await status(denied,"GET",path(a),403);
      await status(denied,"POST",list,403,{name:"Fictional forbidden"});
      await status(denied,"PATCH",path(a),403,{name:"Fictional forbidden"});
      await status(denied,"DELETE",path(archived),403,{confirmation:archiveName});
      assertRedirectOrNotFound(await denied.request("GET",page),"/dashboard");
      assertRedirectOrNotFound(await denied.request("GET",page+"/"+a),"/dashboard");
    });
    await check("manager and Club Admin hold own access; cannot read another tenant; Beta cannot read Alpha", async () => {
      await assertList(manager,[a,archived]); await assertList(admin,[a,archived]); await assertList(betaManager,[b]);
      for (const c of [manager,admin]) {
        await status(c,"GET",path(b),404);
        await status(c,"PATCH",path(b),404,{name:"Fictional crossing"});
        await status(c,"PATCH",path(b),404,{status:"INACTIVE",expectedStatus:"ACTIVE"});
        await status(c,"PATCH",path(b),404,{channel:"website",visible:true,expected:false});
        assertRedirectOrNotFound(await c.request("GET",page+"/"+b),null);
      }
      await status(admin,"DELETE",path(b),404,{confirmation:bName});
      await status(betaManager,"GET",path(a),404);
      await status(betaManager,"PATCH",path(a),404,{name:"Fictional crossing"});
      await status(manager,"DELETE",path(archived),403,{confirmation:archiveName});
    });
    await check("manager SSR create/edit/archive controls and admin-only delete", async () => {
      const d=await html(manager,page); assert.ok(d.doc.querySelector('a[href="/dashboard/sponsoring/new"]'));
      const detail=await html(manager,page+"/"+a);
      assert.ok(ownHeading(detail.doc,aName) && button(detail.doc,"Stammdaten bearbeiten") && button(detail.doc,"Archivieren"));
      assert.ok(detail.doc.querySelector("#sponsor-engagements"));
      const website=detail.doc.querySelector('[role="switch"][aria-label="Website"]'); assert.ok(website && !website.hasAttribute("disabled"));
      const managerArchive=await html(manager,page+"/"+archived);
      assert.ok(!button(managerArchive.doc,"Endgültig löschen"));
      const adminArchive=await html(admin,page+"/"+archived);
      assert.ok(button(adminArchive.doc,"Endgültig löschen"));
      assert.ok(ownHeading((await html(manager,page+"/new")).doc,"Neuer Sponsor"));
    });
    await check("already authenticated reader and Club Admin lose access after membership revocation", async () => {
      await assertList(revocable,[a,archived]); await assertList(revokedAdmin,[a,archived]);
      const result=await db.query('UPDATE "TenantMembership" SET "isActive"=false,"updatedAt"=now() WHERE "userId"=ANY($1::text[])',[ [user("revocable"),user("revocable-admin")] ]);
      assert.equal(result.rowCount,2);
      for (const c of [revocable,revokedAdmin]) {
        for(const [method,p,payload] of [["GET",list,undefined],["GET",path(a),undefined],["PATCH",path(a),{name:"Fictional revocation bypass"}],["DELETE",path(archived),{confirmation:archiveName}]] as const) {
          const r=await c.request(method,p,payload);
          assert.ok([401,403,404].includes(r.status),"Revoked membership retained access: "+r.status);
        }
        const r=await c.request("GET",page+"/"+a);
        if ([301,302,303,307,308].includes(r.status)) {
          assert.ok(![aName,bName].some(n=>r.text.includes(n)));
        } else {
          assert.ok(r.status===200 && r.text.includes("NEXT_REDIRECT") && !r.text.includes(aName),"Revoked membership detail rendered");
        }
      }
    });
    await check("all denied and read-only operations leave original records unchanged", unchanged);
    await check("manager can create, rename, archive and restore only isolated synthetic sponsor; admin-only delete", async () => {
      const created=await status(manager,"POST",list,201,{name:"Fictional Disposable Sponsor"});
      const id=created.json().id;
      assert.ok(typeof id==="string" && id!==a && id!==b && id!==archived);
      const p=path(id);
      await status(manager,"PATCH",p,200,{name:"Fictional Disposable Renamed"});
      await status(manager,"PATCH",p,200,{channel:"website",visible:true,expected:false});
      await status(manager,"PATCH",p,200,{channel:"website",visible:false,expected:true});
      await status(manager,"PATCH",p,200,{status:"INACTIVE",expectedStatus:"ACTIVE"});
      await status(manager,"DELETE",p,403,{confirmation:"Fictional Disposable Renamed"});
      await status(manager,"PATCH",p,200,{status:"ACTIVE",expectedStatus:"INACTIVE"});
      await status(admin,"DELETE",p,409,{confirmation:"Fictional Disposable Renamed"});
      await status(manager,"PATCH",p,200,{status:"INACTIVE",expectedStatus:"ACTIVE"});
      await status(admin,"DELETE",p,400,{confirmation:"Incorrect"});
      await status(admin,"DELETE",p,200,{confirmation:"Fictional Disposable Renamed"});
      await status(admin,"GET",p,404);
      await unchanged();
    });
    await check("Sponsor-only manager and viewer see explicit communication denial without private history", async () => {
      for(const c of [manager,viewer]){
        const d=await html(c,page+"/"+a); const panel=completedCommunicationPanel(d.doc);
        assert.ok(panel?.textContent?.includes("zusätzlich Zugriff auf das Kommunikationscenter"));
        assert.ok(!d.r.text.includes("Fictional Alpha private message")&&!d.r.text.includes("Fictional Beta private message"));
        assert.ok(!button(d.doc,"Nachricht verfassen"));
      }
    });
    await check("Scoped inbox reader sees own sponsor history without draft composer",async()=>{
      const d=await html(commReader,page+"/"+a); const panel=completedCommunicationPanel(d.doc);
      assert.ok(panel?.textContent?.includes("Fictional Alpha private message"));
      assert.ok(panel?.textContent?.includes("Lesemodus"));
      assert.ok(!button(d.doc,"Nachricht verfassen"));
      assert.ok(!d.r.text.includes("Fictional Beta private message"));
    });
    await check("Scoped manager can review draft; archive stays read-only and cross-tenant cursor cannot expose foreign message",async()=>{
      const d=await html(commManager,page+"/"+a);
      assert.ok(completedCommunicationPanel(d.doc)?.textContent?.includes("Fictional Alpha private message"));
      assert.ok(button(d.doc,"Nachricht verfassen"));
      const archivedDetail=await html(commManager,page+"/"+archived);
      assert.ok(completedCommunicationPanel(archivedDetail.doc)?.textContent?.includes("Fictional archived private message"));
      assert.ok(!button(archivedDetail.doc,"Nachricht verfassen"));
      const foreignCursor=await html(commManager,page+"/"+a+"?recordBefore=comm-beta-message");
      assert.ok(!foreignCursor.r.text.includes("Fictional Beta private message"));
      assertRedirectOrNotFound(await commManager.request("GET",page+"/"+b),null);
      assertRedirectOrNotFound(await inboxOnly.request("GET",page+"/"+a),"/dashboard");
    });
    await check("Custom tenant labels are independent from lifecycle, and labels cannot be written by reader or another tenant",async()=>{
      await status(manager,"PATCH",path(a),200,{labels:["Lead","Inactive"],labelColorChanges:[{label:"Lead",color:"green"}]});
      const data=(await status(manager,"GET",path(a),200)).json().organisation;
      assert.deepEqual(data.labels,["Lead","Inactive"]); assert.equal(data.status,"ACTIVE");
      await status(viewer,"PATCH",path(a),403,{labels:["Forbidden"]});
      await status(betaManager,"PATCH",path(a),404,{labels:["Forbidden"]});
      const betaData=(await status(betaManager,"GET",path(b),200)).json().organisation; assert.deepEqual(betaData.labels,[]);
      await status(manager,"PATCH",path(a),200,{labels:[]});
      await unchanged();
    });
    console.log("UNIFIED COMMUNICATION ACCESS ACCEPTANCE: "+passed+"/14 scenario groups passed; original synthetic sponsor records intact. No remote DB or external providers.");
    await browserLab(commManager,commReader);
  } finally { await db.end(); }
}
main().catch(error => { console.error("Isolated access acceptance failed after "+passed+" scenario groups:", error instanceof Error ? error.message : "unknown error"); process.exitCode=1; });
