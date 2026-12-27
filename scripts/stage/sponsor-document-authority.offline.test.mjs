// Real Prisma relations, current document grant, exact sponsor/tenant SQL,
// and strict audit writer. Only fictional users, sponsors and bytes; no network.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
import { currentDocumentGrant } from "../../lib/sponsoring/document-access";
import { scanPendingSponsorDocument } from "../../lib/sponsoring/private-document-scan";
import { documentIndex } from "../../lib/sponsoring/document-index";
import { GET, POST } from "../../app/(admin)/dashboard/sponsoring/[id]/documents/route";

let fixture, db;
const state = vi.hoisted(()=>({tenant:"fiction", actor:"manager", effective:undefined, impersonating:false}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){return db;}}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:async()=>({user:{id:state.actor,effectiveUserId:state.effective,isImpersonating:state.impersonating}})}));
vi.mock("@/lib/sponsoring/sponsor-route-access",()=>({requireSponsorRouteAccess:async()=>({tenant:{id:state.tenant},userId:state.actor,canChangeSponsorStatus:true})}));
const keys=[P.SPONSORING_MANAGE,P.SPONSORING_VIEW];
const scope=()=>currentDocumentGrant(state.tenant,state.actor);
const manager="manager",club="fiction",foreign="other",sponsor="fiction-sponsor";
const url=id=>`https://fixture.invalid/dashboard/sponsoring/${id}/documents`;
const context=id=>({params:Promise.resolve({id})});
const read=(file,id=sponsor)=>GET(new Request(url(id)+"?file="+file),context(id));
async function change(action,file,id=sponsor){
  const data=new FormData();data.set("action",action);
  if(action==="add"){
    data.set("title","Fictional sensitive title");data.set("category","Nachtrag");
    data.set("pdf",new File(["%PDF-1.4\n% synthetic\n%%EOF"],"fixture.pdf",{type:"application/pdf"}));
  }else data.set("file",file);
  const request=new Request(url(id),{method:"POST",body:data,headers:{origin:"https://fixture.invalid","X-SCE-Document-Request":"inline"}});
  request.headers.set("content-length",String((await request.clone().arrayBuffer()).byteLength));
  return (await POST(request,context(id))).status;
}
const providerId="synthetic_local";
const scan=file=>scanPendingSponsorDocument(sponsor,file,{providerId,scan:async({bytes,requestId})=>({providerId,requestId,outcome:"CLEAN",checksumSha256:createHash("sha256").update(bytes).digest("hex")})},providerId);

beforeAll(async()=>{
  fixture=await accessDatabase();db=fixture.db;
  // The existing migration is deliberately not in Prisma schema diff. Apply
  // once to this disposable database only, never to hosted STAGE or PROD.
  for(const sql of readFileSync(new URL("../../prisma/migrations/20261225204000_private_sponsor_documents/migration.sql",import.meta.url),"utf8").split(";").map(x=>x.trim()).filter(Boolean))await db.$executeRawUnsafe(sql);
  await db.tenant.createMany({data:[club,foreign].map(id=>({id,key:id,name:id}))});
  await db.user.createMany({data:[manager,"reader"].map(id=>({id,email:`${id}@example.invalid`,passwordHash:"!",firstName:"Synthetic",lastName:"Only"}))});
  await db.tenantMembership.createMany({data:[manager,"reader"].map(userId=>({tenantId:club,userId}))});
  await db.permission.createMany({data:keys.map(key=>({id:key,key,name:key,module:"USERS",grantableByAdmin:true}))});
  await db.role.createMany({data:[{id:"manage",key:"doc-manage",name:"Fictional manage",scope:"TENANT",tenantId:club},{id:"read",key:"doc-read",name:"Fictional read",scope:"TENANT",tenantId:club}]});
  await db.rolePermission.createMany({data:[{roleId:"manage",permissionId:P.SPONSORING_MANAGE},{roleId:"read",permissionId:P.SPONSORING_VIEW}]});
  await db.userRole.createMany({data:[{roleId:"manage",userId:manager,tenantId:club},{roleId:"read",userId:"reader",tenantId:club}]});
  await db.sponsorOrganisation.createMany({data:[{id:sponsor,tenantId:club,name:"Fictional Sponsor"},{id:"same-club",tenantId:club,name:"Another fictional sponsor"},{id:"other-sponsor",tenantId:foreign,name:"Other fictional club"}]});
});
afterAll(async()=>fixture?.close());

test("actual permission relations prevent cross-tenant and read-only access; document audit has no contract text",async()=>{
  expect(await scope()).toBe(true);
  expect(await change("add")).toBe(204);
  const [{id:file,state:status}]=(await documentIndex(sponsor,true)).entries;
  expect(status).toBe("pending");
  expect((await read(file)).status).toBe(404);
  expect(await scan(file)).toBe("CLEAN");
  expect((await read(file)).status).toBe(200);
  expect((await read(file,"same-club")).status).toBe(404);
  expect(await change("archive",file,"same-club")).toBe(409);
  state.tenant=foreign;
  expect(await scope()).toBe(false);
  expect(await documentIndex(sponsor,true)).toBeNull();
  expect((await read(file)).status).toBe(404);
  expect(await change("archive",file)).toBe(404);
  state.tenant=club;state.actor="reader";
  expect(await scope()).toBe(false);
  expect(await documentIndex(sponsor,true)).toBeNull();
  expect((await read(file)).status).toBe(404);
  expect(await change("archive",file)).toBe(404);
  state.actor=manager;
  const deny=await db.userPermissionOverride.create({data:{tenantId:club,userId:manager,permissionId:P.SPONSORING_MANAGE,effect:"DENY"}});
  try{
    expect(await scope()).toBe(false);
    expect((await read(file)).status).toBe(404);
    expect(await change("archive",file)).toBe(404);
  }finally{await db.userPermissionOverride.delete({where:{id:deny.id}});}
  state.effective="reader";
  expect(await scope()).toBe(false);
  state.effective=undefined;state.impersonating=true;
  expect(await scope()).toBe(false);
  state.impersonating=false;
  expect(await change("archive",file)).toBe(204);
  expect((await read(file)).status).toBe(404);
  expect(await change("restore",file)).toBe(204);
  expect((await read(file)).status).toBe(200);
  const events=await db.auditLog.findMany({where:{tenantId:club,entityType:"SponsorPrivateDocument",entityId:file}});
  expect(events.map(e=>e.action).sort()).toEqual(["archived","restored","scan_clean","uploaded"].map(x=>`sponsor.document.${x}`));
  for(const e of events){expect(e.actorUserId).toBe(manager);expect(e.beforeJson).toBeNull();expect(e.afterJson).toBeNull();expect(e.metadataJson).toEqual({outcome:"SUCCESS"});}
});
