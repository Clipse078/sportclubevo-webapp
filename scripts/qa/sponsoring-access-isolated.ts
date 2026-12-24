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
async function html(c: TestClient, p: string) {
  const r = await status(c, "GET", p, 200);
  // Inspect server-rendered markup, never execute serialized scripts or load externals.
  const doc = new JSDOM(r.text).window.document;
  return { r, doc, text: Array.from(doc.querySelectorAll("main")).map(e => e.textContent ?? "").join(" ") };
}
const ownHeading = (doc: Document, name: string) => Array.from(doc.querySelectorAll("h1")).some(h => h.textContent?.trim() === name);
const button = (doc: Document, label: string) => Array.from(doc.querySelectorAll("button")).some(e => e.textContent?.trim() === label);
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

async function main() {
  await db.connect();
  try {
    await seed();
    const anonymous=client(), viewer=client(), manager=client(), admin=client(), denied=client(), revocable=client(), revokedAdmin=client(), betaManager=client();
    for (const [c,key,t] of [[viewer,"viewer",alpha],[manager,"manager",alpha],[admin,"admin",alpha],[denied,"denied",alpha],[revocable,"revocable",alpha],[revokedAdmin,"revocable-admin",alpha],[betaManager,"beta-manager",beta]] as const)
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
    console.log("ISOLATED SPONSORING ACCESS ACCEPTANCE: "+passed+"/10 scenario groups passed; original synthetic sponsor records intact. No remote DB or external providers.");
  } finally { await db.end(); }
}
main().catch(error => { console.error("Isolated access acceptance failed after "+passed+" scenario groups:", error instanceof Error ? error.message : "unknown error"); process.exitCode=1; });
