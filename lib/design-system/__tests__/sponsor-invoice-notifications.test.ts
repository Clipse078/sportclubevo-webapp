import { expect,it,vi } from "vitest";
import { eligibleInvoiceNotificationRecipients, invoiceNotificationKey, notifyInvoiceWorkflow } from "@/lib/sponsoring/engagements/notifications";
import { readPermissionBatch } from "@/lib/permissions/services/effective-permission-resolver";
import { loadEffectivePreferencesForUsers } from "@/lib/notifications/preference-service";
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readPermissionBatch:vi.fn()}));
vi.mock("@/lib/notifications/preference-service",()=>({loadEffectivePreferencesForUsers:vi.fn()}));
it("limits in-app request and question notifications to eligible active tenant users and deduplicates versions",async()=>{
 const permissions=new Map([
   ["finance",{tenant:["finance.view","finance.admin"],platform:[]}],
   ["read-only",{tenant:["finance.view"],platform:[]}],
   ["sponsor",{tenant:["sponsoring.manage"],platform:[]}],
   ["sponsor2",{tenant:["sponsoring.manage"],platform:[]}],
   ["outside",{tenant:["finance.view","finance.admin"],platform:[]}],
 ]);
 const active=["finance","read-only","sponsor","sponsor2"];
 expect(eligibleInvoiceNotificationRecipients(active,permissions,"request")).toEqual(["finance"]);
 expect(eligibleInvoiceNotificationRecipients(active,permissions,"question","sponsor")).toEqual(["sponsor"]);
 expect(eligibleInvoiceNotificationRecipients(active,permissions,"question","outside")).toEqual(["sponsor","sponsor2"]);
 const events=[{id:"r",workflowVersion:1,requestedBy:"sponsor",sponsorId:"s"}];
 expect(invoiceNotificationKey("request",events,"finance")).not.toBe(invoiceNotificationKey("request",[{...events[0],workflowVersion:2}],"finance"));
 expect(invoiceNotificationKey("request",events,"finance")).not.toBe(invoiceNotificationKey("question",events,"finance"));
 vi.mocked(readPermissionBatch).mockResolvedValue(permissions);
 vi.mocked(loadEffectivePreferencesForUsers).mockResolvedValue(new Map([["finance",{inAppEnabled:true,emailEnabled:true,pushEnabled:true}]]));
 const create=vi.fn(async()=>[{id:"n"}]),deliver=vi.fn(async()=>({count:1}));
 const tx={tenantMembership:{findMany:vi.fn(async()=>active.map(userId=>({userId})))},notification:{createManyAndReturn:create},notificationDelivery:{createMany:deliver}};
 await notifyInvoiceWorkflow(tx as unknown as Parameters<typeof notifyInvoiceWorkflow>[0],"a","request",events);
 expect(create).toHaveBeenCalledWith(expect.objectContaining({skipDuplicates:true,data:[expect.objectContaining({tenantId:"a",recipientUserId:"finance",type:"SPONSOR_INVOICE_WORKFLOW"})]}));
 expect(deliver).toHaveBeenCalledWith(expect.objectContaining({data:[expect.objectContaining({channel:"IN_APP",status:"SENT"})]}));
});
