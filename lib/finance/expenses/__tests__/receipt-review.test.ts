import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { reviewExpenseReceipt, type VerifiedExpenseReceipt } from "../receipt-review";

vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId="cw04", partyId="supplier", costCenterId="cost";
const verified: VerifiedExpenseReceipt={tenantId,partyId,costCenterId,claimantUserId:"claimant",
  linkedBillId:"bill",receiptDocumentId:"receipt",receiptVersionId:"immutable",amountMinor:3500,currency:"CHF",partyVersion:1,number:" Ａ  10 "};
const review=(userId="reviewer",receipt=verified, overrides={})=>
  reviewExpenseReceipt(fixture.db,{id:userId,activeTenantId:tenantId,activeMembershipId:"m-"+userId,...overrides},receipt);

beforeAll(async()=>{
  fixture=await accessMigratedDatabase();
  const db=fixture.db;
  await db.tenant.create({data:{id:tenantId,name:"Synthetic",key:tenantId}});
  const role=await db.role.create({data:{tenantId,name:"Scoped review",key:"review",scope:"TENANT"}});
  for(const key of [P.FINANCE_VIEW,P.FINANCE_ADMIN,P.FINANCE_COMMITMENT_APPROVE,P.WORKSPACE_VIEW]){
    const permission=await db.permission.upsert({where:{key},update:{},create:{key,name:key,module:"FINANCE",scope:"TENANT"}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  for(const id of ["claimant","clerk","reviewer","outsider"]){
    await db.user.create({data:{id,email:id+"@test.invalid",passwordHash:"fixture",firstName:"Synthetic",lastName:id}});
    await db.tenantMembership.create({data:{tenantId,userId:id,id:"m-"+id}});
    if(id!=="outsider")await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
  }
  await db.workspaceDocument.create({data:{id:"receipt",tenantId,name:"Private receipt",accessInheritanceMode:"EXPLICIT"}});
  for (const userId of ["reviewer","clerk"]) {
    await db.person.create({data:{tenantId,userId,id:"person-"+userId,firstName:"Synthetic",lastName:userId}});
    await db.workspaceAccessGrant.create({data:{tenantId,id:"grant-"+userId,resourceType:"DOCUMENT",
      subjectType:"PERSON",personId:"person-"+userId,documentId:"receipt",accessLevel:"VIEW"}});
  }
  await db.workspaceDocumentVersion.create({data:{id:"immutable",documentId:"receipt",tenantId,
    versionNumber:1,filename:"private.jpg",storageKey:"unused",mimeType:"image/jpeg",sizeBytes:123}});
  await db.workspaceDocument.update({where:{id:"receipt"},data:{currentVersionId:"immutable"}});
  await db.workspaceDocumentVersionScan.create({data:{workspaceDocumentVersionId:"immutable",tenantId,state:"CLEAN"}});
  await db.financeCostCenter.create({data:{tenantId,id:costCenterId,name:"Travel"}});
  await db.clubFinanceParty.create({data:{id:partyId,tenantId,name:"Fixture",identity:"custom:fixture",email:"private@test.invalid",
    address:{},supplier:true,customer:false,updatedBy:"clerk"}});
  await db.clubSupplierBill.create({data:{id:"bill",tenantId,partyId,number:"A10",normalized:"a10",title:"Travel",
    supplierName:"Private",issuedOn:"2027-01-01",dueOn:"2027-01-31",amountMinor:3500,currency:"CHF",
    createdBy:"clerk",evidence:"expense-version:immutable"}});
},120000);
afterAll(async()=>{await fixture?.close();});
it("withholds the receipt review if the session membership changes after the snapshot", async () => {
  const { db } = fixture;
  const original = "m-reviewer";
  const replacement = original + "-replacement";
  let changed = false;
  // Change only the exact membership after the real transaction completes.
  // The account, tenant and role assignments remain valid.
  const client = new Proxy(db, {
    get(target, key) {
      if (key !== "$transaction") return Reflect.get(target, key);
      return async (...args: Parameters<typeof db.$transaction>) => {
        const result = await db.$transaction(...args);
        await db.tenantMembership.update({ where: { id: original }, data: { id: replacement } });
        changed = true;
        return result;
      };
    },
  });
  try {
    await expect(reviewExpenseReceipt(client, {id:"reviewer",activeTenantId:tenantId,activeMembershipId:original}, verified)).rejects.toThrow("Spesenbeleg");
    expect(changed).toBe(true);
  } finally {
    if (changed) await db.tenantMembership.update({ where: { id: replacement }, data: { id: original } });
  }
  await expect(review()).resolves.toBeDefined();
});

it("limits review to a second authorised user distinct from claimant and clerk",async()=>{
  expect(await review()).toEqual({stage:"AWAITING_APPROVAL",separateReviewer:true});
  await expect(review("claimant")).rejects.toThrow();
  expect((await review("clerk")).separateReviewer).toBe(false);
  await expect(review("outsider")).rejects.toThrow();
});
it("fails closed for other clubs, altered amounts, missing cost centres and stale suppliers",async()=>{
  for(const change of [{tenantId:"foreign"},{partyVersion:2},{costCenterId:"absent"},{amountMinor:0},{receiptVersionId:"different"},{receiptDocumentId:"other"}])
    await expect(review("reviewer",{...verified,...change})).rejects.toThrow();
  for(const change of [{number:"new"},{amountMinor:3600}])
    expect((await review("reviewer",{...verified,...change})).stage).toBe("REVIEW_REQUIRED");
  await expect(review("reviewer",{...verified,linkedBillId:null,receiptVersionId:"new",number:"new"})).rejects.toThrow();
  expect((await review("reviewer",{...verified,linkedBillId:null,number:"new"})).stage).toBe("REVIEW_REQUIRED");
});
it("withholds register status if the current reviewer loses document access",async()=>{
  const db=fixture.db;
  const grant=await db.workspaceAccessGrant.findUniqueOrThrow({where:{id:"grant-reviewer"}});
  await db.workspaceAccessGrant.delete({where:{id:grant.id}});
  try {
    await expect(review()).rejects.toThrow("Spesenbeleg nicht verfügbar");
  } finally {
    await db.workspaceAccessGrant.create({data:grant});
  }
  expect(await review()).toEqual({stage:"AWAITING_APPROVAL",separateReviewer:true});
});
it("requires the precise current active version with a clean scan, even on an existing bill",async()=>{
  const db=fixture.db, where={workspaceDocumentVersionId:"immutable"};
  try {
    for (const state of ["PENDING","NOT_SCANNED","BLOCKED","INFECTED","SCAN_FAILED"] as const) {
      await db.workspaceDocumentVersionScan.update({where,data:{state}});
      await expect(review()).rejects.toThrow("Spesenbeleg nicht verfügbar");
    }
    await db.workspaceDocumentVersionScan.update({where,data:{state:"CLEAN"}});
    await db.workspaceDocument.update({where:{id:"receipt"},data:{currentVersionId:null}});
    await expect(review()).rejects.toThrow("Spesenbeleg nicht verfügbar");
    await db.workspaceDocument.update({where:{id:"receipt"},data:{currentVersionId:"immutable",archivedAt:new Date(),status:"ARCHIVED"}});
    await expect(review()).rejects.toThrow("Spesenbeleg nicht verfügbar");
  } finally {
    await db.workspaceDocumentVersionScan.update({where,data:{state:"CLEAN"}});
    await db.workspaceDocument.update({where:{id:"receipt"},data:{currentVersionId:"immutable",archivedAt:null,status:"ACTIVE"}});
  }
});
it("requires the live Workspace grant even with individual document access",async()=>{
  const db=fixture.db;
  const permission=await db.permission.findUniqueOrThrow({where:{key:P.WORKSPACE_VIEW}});
  const denial=await db.userPermissionOverride.create({data:{tenantId,userId:"reviewer",permissionId:permission.id,effect:"DENY"}});
  try {
    await expect(review()).rejects.toThrow("Spesenbeleg nicht verfügbar");
  } finally {
    await db.userPermissionOverride.delete({where:{id:denial.id}});
  }
});
it("identifies a new readable receipt without creating a second register entry",async()=>{
  const db=fixture.db;
  await db.workspaceDocument.create({data:{id:"new-document",tenantId,name:"New receipt",accessInheritanceMode:"EXPLICIT"}});
  await db.workspaceAccessGrant.create({data:{tenantId,resourceType:"DOCUMENT",subjectType:"PERSON",
    personId:"person-reviewer",documentId:"new-document",accessLevel:"VIEW"}});
  await db.workspaceDocumentVersion.create({data:{id:"new-version",documentId:"new-document",tenantId,
    versionNumber:1,filename:"other.jpg",storageKey:"unused-second",mimeType:"image/jpeg",sizeBytes:123}});
  await db.workspaceDocument.update({where:{id:"new-document"},data:{currentVersionId:"new-version"}});
  await db.workspaceDocumentVersionScan.create({data:{workspaceDocumentVersionId:"new-version",tenantId,state:"CLEAN"}});
  const next={...verified,receiptDocumentId:"new-document",receiptVersionId:"new-version",number:"new",linkedBillId:null};
  expect(await review("reviewer",next)).toEqual({stage:"UNLINKED",separateReviewer:false});
  await expect(review("clerk",next)).rejects.toThrow("Spesenbeleg nicht verfügbar");
  expect(await db.clubSupplierBill.count({where:{tenantId}})).toBe(1);
});
it("holds a replacement scan of a booked receipt even with another supplier and number", async () => {
  const db = fixture.db;
  const documentId = verified.receiptDocumentId;
  const original = { id: verified.receiptVersionId };
  const replacement = { ...verified, receiptVersionId: "replacement", number: "A11",
    partyId: "replacement-party", linkedBillId: null };
  await db.clubFinanceParty.create({ data: { id: replacement.partyId, tenantId, name: "Other supplier",
    identity: "custom:replacement", email: "fixture@test.invalid", address: {}, supplier: true, customer: false, updatedBy: "clerk" } });
  await db.workspaceDocumentVersion.update({ where: original, data: { status: "SUPERSEDED" } });
  try {
    await db.workspaceDocumentVersion.create({ data: { id: replacement.receiptVersionId, documentId, tenantId,
      versionNumber: 2, filename: "replacement.jpg", storageKey: "local-only", mimeType: "image/jpeg", sizeBytes: 200 } });
    await db.workspaceDocumentVersionScan.create({ data: {
      workspaceDocumentVersionId: replacement.receiptVersionId, tenantId, state: "CLEAN",
    } });
    await db.workspaceDocument.update({ where: { id: documentId }, data: { currentVersionId: replacement.receiptVersionId } });
    await expect(review()).rejects.toThrow("Spesenbeleg nicht verfügbar");
    expect(await review("reviewer", replacement)).toEqual({ stage: "REVIEW_REQUIRED", separateReviewer: false });
    expect(await db.clubSupplierBill.count({ where: { tenantId } })).toBe(1);
  } finally {
    await db.workspaceDocument.update({ where: { id: documentId }, data: { currentVersionId: original.id } });
    await db.workspaceDocumentVersion.updateMany({ where: { id: replacement.receiptVersionId, tenantId }, data: { status: "SUPERSEDED" } });
    await db.workspaceDocumentVersion.update({ where: original, data: { status: "CURRENT" } });
  }
});
it("requires the current reviewer membership and honours a revoked approval grant",async()=>{
  for (const override of [{isImpersonating:true},{activeMembershipId:"stale"},{effectiveUserId:"clerk"}])
    await expect(review("reviewer",verified,override)).rejects.toThrow();
  const db = fixture.db;
  const permission = await db.permission.findUniqueOrThrow({where:{key:P.FINANCE_COMMITMENT_APPROVE}});
  const denial = await db.userPermissionOverride.create({data:{
    tenantId,userId:"reviewer",permissionId:permission.id,effect:"DENY",
  }});
  try {
    expect(await review()).toEqual({stage:"AWAITING_APPROVAL",separateReviewer:false});
  } finally {
    await db.userPermissionOverride.delete({where:{id:denial.id}});
  }
  expect((await review()).separateReviewer).toBe(true);
});

it("never treats a free-text marker as a verified claim link",async()=>{
  for (const linkedBillId of [null,"missing"]) {
    expect((await review("reviewer",{...verified,linkedBillId})).stage).toBe("REVIEW_REQUIRED");
  }
});
it("holds two register entries for one receipt even with different numbers",async()=>{
  const db=fixture.db;
  const row=await db.clubSupplierBill.findFirstOrThrow({where:{tenantId}});
  await db.clubSupplierBill.create({data:{...row,id:"copy",number:"B20",normalized:"b20"}});
  try { expect((await review()).stage).toBe("REVIEW_REQUIRED"); }
  finally { await db.clubSupplierBill.deleteMany({where:{id:"copy",tenantId}}); }
});
it("holds inconsistent register chronology, incomplete identities and invalid issue days",async()=>{
  const where={tenantId,id:"bill"}, bills=fixture.db.clubSupplierBill;
  const approvedAt=new Date("2027-01-02T08:00:00Z");
  const approved={status:"APPROVED",approvedBy:"reviewer",approvedAt,issuedOn:"2027-01-01"};
  const paid={...approved,status:"PAID",closedBy:"clerk",paidOn:"2027-01-02",closedAt:new Date(+approvedAt+1)};
  try{
    for(const change of [{approvedBy:"claimant "},{closedBy:" "},{issuedOn:"2026-11-31"},
        {closedAt:new Date(+approvedAt-1)}]){
      await bills.updateMany({where,data:{...paid,...change}});
      expect(await review()).toEqual({stage:"REVIEW_REQUIRED",separateReviewer:false});
    }
    await bills.updateMany({where,data:paid});
    expect((await review()).stage).toBe("PAYMENT_RECORDED_UNRECONCILED");
  }finally{
    await bills.updateMany({where,data:{status:"PENDING",issuedOn:"2027-01-01",
      approvedAt:null,approvedBy:null,closedBy:null,closedAt:null,paidOn:null}});
  }
});
it("does not confuse a self-approved bill or manual paid mark with a reconciled claim",async()=>{
  const db=fixture.db, where={tenantId,id:"bill"};
  await db.clubSupplierBill.updateMany({where,data:{status:"APPROVED",approvedBy:"claimant",approvedAt:new Date()}});
  expect((await review()).stage).toBe("REVIEW_REQUIRED");
  await db.clubSupplierBill.updateMany({where,data:{approvedBy:"reviewer"}});
  expect((await review()).stage).toBe("APPROVED");
  await db.clubSupplierBill.updateMany({where,data:{status:"PAID",paidOn:"2027-01-02",closedAt:new Date(),closedBy:"clerk"}});
  expect(await review()).toEqual({stage:"PAYMENT_RECORDED_UNRECONCILED",separateReviewer:false});
  // The migrated register itself rejects an anonymous payment.
  await expect(db.clubSupplierBill.updateMany({where,data:{closedBy:null}})).rejects.toThrow();
  for (const data of [{paidOn:"2027-02-30"},{status:"VOID",paidOn:null}]) {
    await db.clubSupplierBill.updateMany({where,data});
    expect((await review()).stage).toBe("REVIEW_REQUIRED");
  }
  expect(await db.clubSupplierBill.count({where:{tenantId}})).toBe(1);
});
