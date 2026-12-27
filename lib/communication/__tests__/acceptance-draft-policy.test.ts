import { afterEach, expect, test, vi } from "vitest";
import { assertCommunicationPublicationAllowed, communicationIsDraftOnly, ACCEPTANCE_DRAFT_ONLY_NOTICE } from "../acceptance-draft-policy";
import { markCampaignReady, publishCampaign } from "../campaign/campaign-service";
import { publishClubCommunication } from "../club/club-communication-service";
import { sendClubFormalCommunication } from "../club/club-formal-communication-service";
import { publishTeamCommunication } from "../team/team-communication-service";
import { sendTeamChatMessage } from "../team/team-chat-service";
import { sendEventContextCommunication, sendEventNoResponseSmartReminder } from "../event/event-communication-service";
import { sendPollNonResponderSmartReminder } from "../smart-reminders/poll-reminder-service";
import { sendRequestNonResponderSmartReminder, sendRequestOpenCapacitySmartReminder } from "../smart-reminders/request-reminder-service";
import { createCommunicationReminderSchedule } from "../smart-reminders/reminder-schedule-service";
import { createPlatformCommunicationPublicationSchedule, reschedulePlatformCommunicationPublication } from "../scheduling/publication-schedule-service";
import { publishScheduledPlatformCommunication } from "../scheduling/publication-schedule-publish-bridge";
import { processDuePlatformCommunicationPublicationSchedules } from "../scheduling/publication-schedule-processor";
import { processDueCommunicationReminderSchedules } from "../smart-reminders/reminder-schedule-processor";
import { enqueuePlatformCommunicationEmailDeliveries } from "../platform-email/platform-email-dispatch-service";
import { processPendingPlatformCommunicationEmailDeliveries, recoverStalePlatformEmailProcessingAttempts } from "../platform-email/platform-email-delivery-processor";
import { dispatchReviewedRecordDeliveryAttempt } from "../record-delivery-dispatch";
import { recoverRecordDeliveryFromResend } from "../record-delivery-recovery";
import { reserveSponsorRecordDelivery } from "../sponsor/sponsor-record-delivery-reservation";
import { dispatchReservedSponsorRecordAttempt } from "../sponsor/sponsor-record-delivery-dispatch";
import { deliverSponsorRecordBatch } from "../sponsor/sponsor-record-delivery-batch";
import { sendPlatformEmailTestDelivery } from "../platform-email/platform-email-test-delivery-service";

const traps=vi.hoisted(()=>({db:vi.fn(()=>{throw Error("Unexpected database access in isolated publication test");}),transport:vi.fn(()=>{throw Error("Unexpected transport in isolated publication test");})}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:new Proxy({}, {get:()=>traps.db()})}));
vi.mock("@/auth",()=>({auth:async()=>null}));
vi.mock("@/lib/email/outbound-email-transport",()=>({sendOutboundEmail:traps.transport,OutboundEmailTransportError:class extends Error{}}));
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});

function acceptance(){
  vi.stubEnv("VERCEL_TARGET_ENV","acceptance");
  vi.stubEnv("VERCEL_ENV","preview");
  vi.stubEnv("APP_ENV","prod");
  // Even an explicit external provider allowlist cannot override draft-only.
  vi.stubEnv("ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS","resend,cron,web-push");
}

test("all publication, send and scheduling entry points refuse acceptance before any DB access",async()=>{
  acceptance();
  const fixture={tenantId:"fiction",senderUserId:"synthetic",actorUserId:"synthetic",campaignId:"mock",communicationId:"mock",viewerCanSend:true} as never;
  const blocked=[markCampaignReady,publishCampaign,publishClubCommunication,sendClubFormalCommunication,publishTeamCommunication,sendTeamChatMessage,sendEventContextCommunication,sendEventNoResponseSmartReminder,sendPollNonResponderSmartReminder,sendRequestNonResponderSmartReminder,sendRequestOpenCapacitySmartReminder,createCommunicationReminderSchedule,createPlatformCommunicationPublicationSchedule,reschedulePlatformCommunicationPublication,publishScheduledPlatformCommunication,sendPlatformEmailTestDelivery];
  for(const invoke of blocked)await expect(invoke(fixture)).rejects.toThrow(ACCEPTANCE_DRAFT_ONLY_NOTICE);
  expect(traps.db).not.toHaveBeenCalled();expect(traps.transport).not.toHaveBeenCalled();
});

test("due jobs, recovery and enqueue do not claim, mutate or deliver in acceptance",async()=>{
  acceptance();
  expect(await processDuePlatformCommunicationPublicationSchedules()).toEqual({claimed:0,published:0,failed:0,skipped:0});
  expect(await processDueCommunicationReminderSchedules()).toEqual({executed:0,duplicates:0,skipped:0});
  expect(await processPendingPlatformCommunicationEmailDeliveries()).toEqual({examined:0,sent:0,failed:0,skipped:0,claimed:0});
  expect(await recoverStalePlatformEmailProcessingAttempts()).toBe(0);
  expect(await enqueuePlatformCommunicationEmailDeliveries({tenantId:"fiction",communicationId:"mock",channelIntent:{inApp:false,push:false,email:true}})).toEqual({examined:0,queued:0,skipped:0});
  expect(traps.db).not.toHaveBeenCalled();expect(traps.transport).not.toHaveBeenCalled();
});

test("unwired sponsor record transport, reservation and external discovery remain unavailable",async()=>{
  acceptance();
  await expect(dispatchReviewedRecordDeliveryAttempt({} as never)).rejects.toThrow(ACCEPTANCE_DRAFT_ONLY_NOTICE);
  await expect(reserveSponsorRecordDelivery({} as never)).rejects.toThrow(ACCEPTANCE_DRAFT_ONLY_NOTICE);
  await expect(dispatchReservedSponsorRecordAttempt({} as never,traps.transport)).rejects.toThrow(ACCEPTANCE_DRAFT_ONLY_NOTICE);
  expect(await deliverSponsorRecordBatch({} as never,{} as never)).toEqual({kind:"REJECTED"});
  expect(await recoverRecordDeliveryFromResend({} as never)).toEqual({kind:"IGNORED"});
  expect(traps.db).not.toHaveBeenCalled();expect(traps.transport).not.toHaveBeenCalled();
});

test("misconfigured acceptance remains draft-only; normal stage and production are unchanged",()=>{
  vi.stubEnv("VERCEL_TARGET_ENV","other-preview");vi.stubEnv("VERCEL_ENV","preview");vi.stubEnv("APP_ENV","acceptance");
  expect(communicationIsDraftOnly()).toBe(true);expect(()=>assertCommunicationPublicationAllowed()).toThrow(ACCEPTANCE_DRAFT_ONLY_NOTICE);
  for(const appEnv of ["stage","prod"]){
    vi.stubEnv("VERCEL_TARGET_ENV","production");vi.stubEnv("VERCEL_ENV","production");vi.stubEnv("APP_ENV",appEnv);
    expect(communicationIsDraftOnly()).toBe(false);expect(()=>assertCommunicationPublicationAllowed()).not.toThrow();
  }
});
