import { beforeEach, expect, it, vi } from "vitest";
import { PATCH } from "../route";
import { NotificationAccessError } from "@/lib/notifications/read-service";
const mocks=vi.hoisted(()=>({context:vi.fn(),mark:vi.fn()}));
vi.mock("@/lib/notifications/server-context",()=>({getNotificationRecipientContext:mocks.context}));
vi.mock("@/lib/notifications/read-service",()=>({markNotificationRead:mocks.mark,NotificationAccessError:class extends Error{}}));
const request=(read:boolean)=>PATCH(new Request("http://localhost/api/notifications/id/read",{method:"PATCH",body:JSON.stringify({read,tenantId:"ignored"})}) as never,{params:Promise.resolve({notificationId:"id"})});
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.context.mockResolvedValue({tenantId:"club-a",userId:"user-a"});
  mocks.mark.mockResolvedValue({readAt:null,updatedAt:new Date("2026-12-30T12:00:00Z")});
});
it("returns authoritative read version only after scoped persistence succeeds",async()=>{
  const result=await request(false);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ok:true,readAt:null,updatedAt:"2026-12-30T12:00:00.000Z"});
  expect(mocks.mark).toHaveBeenCalledWith("club-a","user-a","id",false);
});
it("does not disclose confirmation for another recipient or signed-out request",async()=>{
  mocks.mark.mockRejectedValue(new NotificationAccessError());
  expect((await request(true)).status).toBe(404);
  mocks.mark.mockClear();mocks.context.mockResolvedValue(null);
  expect((await request(true)).status).toBe(401);
  expect(mocks.mark).not.toHaveBeenCalled();
});
