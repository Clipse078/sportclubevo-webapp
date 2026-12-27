// Exercise route, index and scan handshake together. Disposable PostgreSQL,
// synthetic bytes, simulated grant and verdict. No scanner service or network.
import { bind, disposable } from "./offline-db.mjs";
import { createHash } from "node:crypto";
import { beforeAll, afterAll, beforeEach, expect, test, vi } from "vitest";
import { GET, POST } from "../../app/(admin)/dashboard/sponsoring/[id]/documents/route";
import { scanPendingSponsorDocument } from "../../lib/sponsoring/private-document-scan";
import { documentIndex } from "../../lib/sponsoring/document-index";

const auth = vi.hoisted(() => ({
  tenant: "one", allowed: true, find: vi.fn(), read: vi.fn(), write: vi.fn(), audit: vi.fn(), transaction: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({
  getRequestAuthSession: async () => ({ user: { id: "alpha" } }),
}));
vi.mock("@/lib/sponsoring/sponsor-route-access", () => ({
  requireSponsorRouteAccess: async () => ({
    tenant: { id: auth.tenant }, userId: "alpha", canChangeSponsorStatus: true,
  }),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findFirst: auth.find },
    user: { findFirst: async () => auth.allowed ? { id: "alpha" } : null },
    $queryRaw: auth.read,
    $executeRaw: auth.write,
    $transaction: auth.transaction,
  },
}));

let db;
beforeAll(async () => {
  db = await disposable(`
    CREATE TABLE "DocumentAuditFixture" (tenant text, actor text, entity text, action text, metadata jsonb);
    CREATE TABLE "Tenant"(id text PRIMARY KEY, timezone text);
    INSERT INTO "Tenant" VALUES ('one','Europe/Zurich'),('two','UTC');
    CREATE TABLE "SponsorOrganisation"(id text PRIMARY KEY, "tenantId" text, status text);
    INSERT INTO "SponsorOrganisation" VALUES ('s1','one','ACTIVE'), ('s2','one','ACTIVE'), ('s3','two','ACTIVE');
  `,
    "20261225204000_private_sponsor_documents");
});
afterAll(async () => db?.close());
beforeEach(async () => {
  auth.tenant = "one";
  auth.allowed = true;
  auth.read.mockReset().mockImplementation(bind(db).$queryRaw);
  auth.write.mockReset().mockImplementation(bind(db).$executeRaw);
  auth.audit.mockReset().mockImplementation(async ({data})=>{
    await db.query('INSERT INTO "DocumentAuditFixture" VALUES ($1,$2,$3,$4,$5)',
      [data.tenantId,data.actorUserId,data.entityId,data.action,JSON.stringify(data.metadataJson)]);
  });
  auth.transaction.mockReset().mockImplementation(async (run,options)=>{
    expect(options).toEqual({isolationLevel:"Serializable"});
    await db.exec("SAVEPOINT document_change");
    try {
      const result=await run({$executeRaw:auth.write,user:{findFirst:async()=>auth.allowed?{id:"alpha"}:null},auditLog:{create:auth.audit}});
      await db.exec("RELEASE SAVEPOINT document_change");
      return result;
    } catch (error) {
      await db.exec("ROLLBACK TO SAVEPOINT document_change; RELEASE SAVEPOINT document_change");
      throw error;
    }
  });
  auth.find.mockReset().mockImplementation(async ({ where }) => {
    const result = await db.query('SELECT id FROM "SponsorOrganisation" WHERE id=$1 AND "tenantId"=$2 AND status=$3',
      [where.id, where.tenantId, where.status]);
    return result.rows[0] ?? null;
  });
  await db.exec("BEGIN");
  return async () => { await db.exec("ROLLBACK"); };
});

const fixture = "%PDF-1.4\n%Synthetic document\n%%EOF";
const context = id => ({ params: Promise.resolve({ id }) });
const url = sponsor => `https://example.invalid/dashboard/sponsoring/${sponsor}/documents`;
const get = (id, sponsor = "s1") => GET(new Request(url(sponsor) + "?file=" + id), context(sponsor));
async function post(action, file, sponsor = "s1") {
  const data = new FormData();
  data.set("action", action);
  if (action === "add") {
    data.set("title", "Testvertrag");
    data.set("category", "Unterzeichneter Vertrag");
    data.set("pdf", new File([fixture], "synthetic.pdf", { type: "application/pdf" }));
  } else {
    data.set("file", file);
  }
  const req = new Request(url(sponsor), {
    method: "POST", body: data, headers: { origin: "https://example.invalid", "X-SCE-Document-Request": "inline" },
  });
  req.headers.set("content-length", String((await req.clone().arrayBuffer()).byteLength));
  return (await POST(req, context(sponsor))).status;
}

const providerId = "local_fixture";
const scan = (id, outcome, during = async () => {}) => scanPendingSponsorDocument("s1", id, {
  providerId,
  async scan({ bytes, requestId }) {
    await during();
    return { providerId, requestId, outcome, checksumSha256: createHash("sha256").update(bytes).digest("hex") };
  },
}, providerId);
async function upload() {
  expect(await post("add")).toBe(204);
  const list = await documentIndex("s1", true);
  expect(list.entries).toHaveLength(1);
  const [entry] = list.entries;
  expect(entry.state).toBe("pending");
  expect(Object.keys(entry).sort()).toEqual(["category", "date", "id", "sizeKb", "state", "title"]);
  return entry.id;
}

test("pending and duplicate PDF, verified release, cross-scope denial, archive and restore", async () => {
  const id = await upload();
  expect(await post("add")).toBe(409);
  expect((await get(id)).status).toBe(404);
  expect(await scanPendingSponsorDocument("s1", id, null, providerId)).toBe("unavailable");
  expect((await get(id)).status).toBe(404);
  expect(await scan(id, "CLEAN")).toBe("CLEAN");
  expect((await documentIndex("s1", true)).entries[0].state).toBe("ready");
  const response = await get(id);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("content-disposition")).toContain("attachment");
  expect(await response.text()).toBe(fixture);
  for (const [tenant, sponsor] of [["two", "s1"], ["two", "s3"], ["one", "s2"]]) {
    auth.tenant = tenant;
    expect((await documentIndex(sponsor, true)).entries).toEqual([]);
    expect((await get(id, sponsor)).status).toBe(404);
    expect([404,409]).toContain(await post("archive", id, sponsor));
  }
  expect(await post("archive", id)).toBe(204);
  expect((await get(id)).status).toBe(404);
  expect(await post("restore", id)).toBe(204);
  expect((await get(id)).status).toBe(200);
  auth.allowed = false;
  expect(await documentIndex("s1", true)).toBeNull();
  expect((await get(id)).status).toBe(404);
  expect(await post("archive", id)).toBe(404);
});

test.each(["INFECTED", "UNSCANNABLE"])("a simulated %s verdict keeps an inert fixture locked", async outcome => {
  const id = await upload();
  expect(await scan(id, outcome)).toBe("REJECTED");
  expect(await scan(id, "CLEAN")).toBe("unavailable");
  expect((await get(id)).status).toBe(404);
  expect((await documentIndex("s1", true)).entries[0].state).toBe("blocked");
});

test("revocation or archive during scan prevents a release", async () => {
  const id = await upload();
  expect(await scan(id, "CLEAN", async () => { auth.allowed = false; })).toBe("unavailable");
  auth.allowed = true;
  expect((await get(id)).status).toBe(404);
  expect(await scan(id, "CLEAN", async () => {
    expect(await post("archive", id)).toBe(204);
  })).toBe("unavailable");
  expect(await post("restore", id)).toBe(204);
  expect((await documentIndex("s1", true)).entries[0].state).toBe("pending");
  expect((await get(id)).status).toBe(404);
});

test("a concurrent archive after reading bytes prevents download", async () => {
  const id = await upload();
  expect(await scan(id, "CLEAN")).toBe("CLEAN");
  auth.read.mockImplementationOnce(async (...args) => {
    const result = await bind(db).$queryRaw(...args);
    expect(await post("archive", id)).toBe(204);
    return result;
  });
  expect((await get(id)).status).toBe(404);
});


test("document history is minimal, append-only and a failed audit rolls back changes", async () => {
  auth.audit.mockRejectedValueOnce(Error("fixture audit unavailable"));
  expect(await post("add")).toBe(409);
  expect((await documentIndex("s1",true)).entries).toEqual([]);
  const id=await upload();
  auth.audit.mockRejectedValueOnce(Error("fixture audit unavailable"));
  expect(await scan(id,"CLEAN")).toBe("pending");
  expect((await get(id)).status).toBe(404);
  expect(await scan(id,"CLEAN")).toBe("CLEAN");
  auth.audit.mockRejectedValueOnce(Error("fixture audit unavailable"));
  expect(await post("archive",id)).toBe(409);
  expect((await get(id)).status).toBe(200);
  expect(await post("archive",id)).toBe(204);
  expect(await post("archive",id)).toBe(409);
  expect(await post("restore",id)).toBe(204);
  const {rows}=await db.query('SELECT * FROM "DocumentAuditFixture"');
  expect(rows).toEqual(["uploaded","scan_clean","archived","restored"].map(action=>({
    tenant:"one",actor:"alpha",entity:id,action:`sponsor.document.${action}`,metadata:{outcome:"SUCCESS"}
  })));
});
