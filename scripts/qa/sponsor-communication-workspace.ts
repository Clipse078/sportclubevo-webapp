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
  assert.ok(ledger.rows[0].n > 0);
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

const other = "sce-synthetic-other-sponsor";
const addr = {company:"alpha-company@example.invalid",billing:"alpha-billing@example.invalid",anna:"alpha-contact@example.invalid",inactive:"alpha-inactive@example.invalid",optout:"alpha-optout@example.invalid",other:"other-billing@example.invalid",foreign:"foreign-mail@example.invalid"};
const nativeId = "record-inbound-"+"a".repeat(64);
async function seedRecipients() {
  await db.query('UPDATE "SponsorOrganisation" SET "companyEmail"=$1,"invoiceEmail"=$2 WHERE id=$3',[addr.company,addr.billing,a]);
  await db.query('UPDATE "SponsorOrganisation" SET "companyEmail"=$1 WHERE id=$2',[addr.foreign,b]);
  await db.query('INSERT INTO "SponsorOrganisation" ("id","tenantId","name","status","companyEmail","updatedAt") VALUES ($1,$2,$3,\'ACTIVE\',$4,now())',[other,alpha,"Fictional other sponsor",addr.other]);
  for (const [key,address,active] of [["anna",addr.anna,true],["inactive",addr.inactive,false],["optout",addr.optout,true]]) {
    await db.query('INSERT INTO "SponsorContact" ("id","tenantId","sponsorOrganisationId","firstName","lastName","email","isActive","updatedAt") VALUES ($1,$2,$3,$4,\'Fixture\',$5,$6,now())',["qa-contact-"+key,alpha,a,key,address,active]);
  }
  await db.query('INSERT INTO "SponsorContactCommunicationPreference" ("id","tenantId","sponsorContactId","category","channel","explicitState","updatedAt") VALUES (\'qa-optout\',$1,\'qa-contact-optout\',\'SPONSOR_COMMERCIAL\',\'EMAIL\',\'DISABLED\',now())',[alpha]);
  await db.query('UPDATE "CommunicationMessage" SET "id"=$1,"fromAddress"=$2,"provider"=\'resend\',"providerMessageId"=\'qa-receipt-1\',"providerEventId"=\'qa-event-1\',"messageIdHeader"=\'<alpha-inbound@example.invalid>\' WHERE id=\'comm-alpha-message\'',[nativeId,addr.anna]);
}
const routeFor=(id:string)=>base+page+"/"+id+"?bereich=kommunikation";
const cookies=(c:TestClient)=>c.cookies().split("; ").filter(Boolean).map(v=>{const i=v.indexOf("=");return {name:v.slice(0,i),value:v.slice(i+1),url:base};});
async function main(){
  await db.connect();
  try {
    await seed(); await seedRecipients();
    const {normalizeCommunicationRecipientEmail}=await import("@/lib/communication/known-email-candidates");
    assert.equal(normalizeCommunicationRecipientEmail(addr.company),addr.company);
    const seeded=await db.query('SELECT "companyEmail","invoiceEmail" FROM "SponsorOrganisation" WHERE id=$1',[a]);
    assert.deepEqual(seeded.rows[0],{companyEmail:addr.company,invoiceEmail:addr.billing});
    const manager=client(),reader=client(),denied=client(),betaManager=client();
    await manager.login("comm-manager",alpha); await reader.login("comm-reader",alpha);
    await denied.login("inbox-only",alpha); await betaManager.login("beta-manager",beta);
    await check("foreign sponsor and missing sponsor permission are fail-closed",async()=>{
      for(const [c,id] of [[manager,b],[betaManager,a],[denied,a]] as const) {
        const res=await c.request("GET",page+"/"+id+"?bereich=kommunikation");
        assert.ok([301,302,303,307,308,403,404].includes(res.status) || (res.status===200 && /NEXT_REDIRECT|NEXT_HTTP_ERROR_FALLBACK;404/.test(res.text)));
        assert.ok(!res.text.includes("Fictional Alpha private message")&&!res.text.includes("Fictional Beta private message"));
      }
    });
    const {chromium}=await import("playwright");
    const browser=await chromium.launch({headless:true,proxy:{server:"http://127.0.0.1:1",bypass:"127.0.0.1,localhost"}});
    try {
      const rc=await browser.newContext({viewport:{width:390,height:844}});
      await rc.addCookies(cookies(reader));
      const rp=await rc.newPage();await rp.goto(routeFor(a));await rp.getByText("Fictional Alpha private message",{exact:true}).first().waitFor({timeout:60000});
      assert.equal(await rp.getByTestId("sponsor-record-composer").count(),0);
      assert.ok(!(await rp.locator('section#context-email-history[aria-labelledby="context-email-history-heading"]').innerText()).includes("Fictional Beta private message"));
      await rc.close();console.log("PASS authenticated read-only sponsor history, no composer");
      for(const width of [320,390,1440]){
        const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce"});
        await ctx.addCookies(cookies(manager));
        const p=await ctx.newPage(); const errors:string[]=[];
        p.on("pageerror",e=>{errors.push(e.message);console.log("Synthetic browser page error: "+e.message.slice(0,250));});
        p.on("response",r=>{if(r.request().method()==="POST")console.log("Synthetic POST status: "+r.status());});
        void p.on("dialog",dialog=>dialog.accept());
        const start=performance.now(); await p.goto(routeFor(a),{waitUntil:"domcontentloaded",timeout:120000});
        const composer=p.getByTestId("sponsor-record-composer");
        await composer.waitFor({timeout:60000});
        const trigger=composer.getByRole("button",{name:"Empfänger",exact:true});
        const picker=p.getByTestId("sponsor-record-recipient-picker");
        await trigger.click({timeout:60000});
        try { await picker.waitFor({timeout:12000}); } catch (err) {
          console.log("PICKER DIAGNOSTIC expanded="+await trigger.getAttribute("aria-expanded")+" composer="+(await composer.innerText()).slice(0,1200));
          throw err;
        }
        console.log("PICKER "+width+"px "+(await picker.innerText()).slice(0,1200));
        try { await picker.locator("label").filter({hasText:addr.company}).getByRole("checkbox").waitFor({timeout:20000}); }
        catch(err) {console.log("RECIPIENT DIAGNOSTIC composer="+(await composer.innerText()).slice(0,2200));throw err;}
        assert.equal(await picker.getByRole("checkbox").count(),3);
        const content=await picker.innerText();
        for(const eligible of [addr.company,addr.billing,addr.anna])assert.ok(content.includes(eligible));
        for(const illegal of [addr.foreign,addr.other,addr.inactive,addr.optout])assert.ok(!content.includes(illegal));
        assert.equal(await p.locator("#sponsor-engagements,#sponsor-comments,#sponsor-overview").count(),0);
        assert.ok(!(await p.locator('section#context-email-history[aria-labelledby="context-email-history-heading"]').innerText()).includes("Fictional Beta private message"));
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Horizontal overflow at "+width);
        await picker.locator("label").filter({hasText:addr.company}).getByRole("checkbox").check();
        await picker.locator("label").filter({hasText:addr.billing}).getByRole("checkbox").check();
        await picker.getByRole("button",{name:"Fertig"}).click();
        await composer.getByRole("textbox",{name:"Betreff"}).fill("Synthetic sponsor review");
        await composer.getByRole("textbox",{name:"Nachricht",exact:true}).fill("Fictional content only");
        const review=composer.getByRole("button",{name:"Nachricht prüfen"});
        await review.click();const result=composer.getByRole("region",{name:"Geprüfte Nachricht"});
        await result.waitFor({timeout:60000});
        assert.ok((await result.innerText()).includes(addr.company)&&(await result.innerText()).includes(addr.billing));
        assert.equal(await composer.getByRole("button",{name:/^(Nachricht senden|Senden)$/}).count(),0);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Preview overflow at "+width);
        console.log("PASS "+width+"px exact scoped addresses, multiple-recipient review, no send or overflow; review ready in "+Math.round(performance.now()-start)+" ms (local browser)");
        if(width===1440){
          // Real Next.js Server Action, deliberately modify only its synthetic selected address.
          const reviewBody=composer.getByRole("textbox",{name:"Nachricht",exact:true});
          for(const wrong of [addr.other,addr.foreign]){
            await reviewBody.fill("Synthetic forged selection "+wrong);
            let changed=0;
            const intercept=async (route:any)=>{
              const req=route.request(), data=req.postData();
              if(req.method()==="POST"&&req.headers()["next-action"]&&typeof data==="string"&&data.includes(addr.billing)){
                changed++;
                await route.continue({postData:data.replaceAll(addr.billing,wrong)});
              } else await route.continue();
            };
            await p.route("**/dashboard/sponsoring/**",intercept);
            await review.click();
            await composer.getByRole("alert").filter({hasText:"Empfängerauswahl ist nicht mehr gültig"}).waitFor({timeout:60000});
            await p.unroute("**/dashboard/sponsoring/**",intercept);
            assert.equal(changed,1);assert.equal(await result.count(),0);
            await trigger.click();await picker.locator("label").filter({hasText:addr.billing}).getByRole("checkbox").check({timeout:60000});
            await picker.locator("label").filter({hasText:addr.company}).getByRole("checkbox").check();
            await picker.getByRole("button",{name:"Fertig"}).click();
            console.log("PASS real forged "+(wrong===addr.other?"same-tenant other-sponsor":"cross-tenant")+" address rejected");
          }
          // Revocation between candidate load and actual review.
          await db.query('UPDATE "SponsorOrganisation" SET "invoiceEmail"=NULL WHERE id=$1',[a]);
          await review.click();
          await composer.getByRole("alert").filter({hasText:"Empfängerauswahl ist nicht mehr gültig"}).waitFor({timeout:60000});
          assert.equal(await result.count(),0);
          await db.query('UPDATE "SponsorOrganisation" SET "invoiceEmail"=$1 WHERE id=$2',[addr.billing,a]);
          await composer.getByRole("button",{name:"Entwurf verwerfen",exact:true}).click();
          await composer.getByRole("button",{name:"Entwurf endgültig verwerfen"}).click();
          await p.getByRole("button",{name:"Antwort vorbereiten für "+addr.anna}).click();
          await picker.locator("label").filter({hasText:addr.anna}).getByRole("checkbox").waitFor({timeout:60000});
          assert.equal(await picker.getByRole("checkbox").count(),1);
          await picker.getByRole("checkbox").check();
          await reviewBody.fill("Direct reply synthetic");
          await review.click();await result.waitFor();assert.ok((await result.innerText()).includes(addr.anna));
          await composer.getByRole("button",{name:"Neue Konversation",exact:true}).click();
          await picker.locator("label").filter({hasText:addr.company}).getByRole("checkbox").check({timeout:60000});
          await picker.getByRole("button",{name:"Fertig"}).click();
          await review.click();await result.waitFor();assert.ok((await result.innerText()).includes(addr.company)&&(await result.innerText()).includes(addr.anna));
          console.log("PASS verified direct reply restricted to original sender; new conversation supports two linked contacts; stale recipient rejected");
        }
        assert.deepEqual(errors,[]);await ctx.close();
      }
    } finally {await browser.close();}
    const messages=await db.query('SELECT count(*)::int AS n FROM "CommunicationMessage"');
    assert.equal(messages.rows[0].n,3);
    const outgoing=await db.query('SELECT count(*)::int AS n FROM "CommunicationMessage" WHERE "direction"=\'OUTBOUND\' OR "status"=\'DRAFT\'');
    assert.equal(outgoing.rows[0].n,0);console.log("PASS no persisted draft, outbound message or remote providers");
    console.log("SPONSOR COMMUNICATION WORKSPACE AUTHENTICATED BROWSER VALIDATION PASSED");
  } finally {await db.end();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
