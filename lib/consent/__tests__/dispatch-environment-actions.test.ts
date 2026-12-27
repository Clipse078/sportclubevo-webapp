import {afterEach,beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({tenant:vi.fn(),send:vi.fn(),provider:vi.fn(),db:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenantId:m.tenant}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:m.db}}));
vi.mock("@/lib/email/mailer",()=>({sendMail:m.send}));
vi.mock("@/lib/consent/provider-delivery-runtime",()=>({checkLiveConsentReminderDelivery:m.provider}));
import {isConsentLiveEnvironment} from "../live-runtime-policy";
import {inspectConsentReleaseConfiguration} from "../release-readiness";
import {processDispatch} from "../dispatch-worker";
import {queueDispatch,saveDispatchOptions,scheduleFirstGroup,myDispatchJobs,dispatchSettings,testDispatch,checkDeliveryStatus} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("NODE_ENV","production");vi.stubEnv("VERCEL_ENV","production");vi.stubEnv("VERCEL_TARGET_ENV","acceptance");vi.stubEnv("SCE_CONSENT_DISPATCH","enabled");});
afterEach(()=>vi.unstubAllEnvs());
it.each([
 ["VERCEL_TARGET_ENV","acceptance"],
 ["APP_ENV","acceptance"],
 ["SCE_DATA_ENVIRONMENT","ACCEPTANCE"],
 ["SCE_DATA_ENVIRONMENT","PREVIEW"],
 ["APP_ENV","local"],
])("%s=%s blocks copied production delivery flags",async(name,value)=>{
 vi.stubEnv("VERCEL_TARGET_ENV","production");vi.stubEnv("APP_ENV","stage");vi.stubEnv("SCE_DATA_ENVIRONMENT","STAGE");
 vi.stubEnv(name,value);
 expect(isConsentLiveEnvironment(process.env)).toBe(false);
 expect(inspectConsentReleaseConfiguration(process.env,"fictional").deploymentSupported).toBe(false);
 const key="ad14d8c2-3523-45eb-91fc-8bc44cb113ba";
 expect(await queueDispatch(key,"fingerprint",Date.now(),true)).toBe(false);
 expect(await saveDispatchOptions([7,14,21],true,true,true,true)).toBe(false);
 expect(await scheduleFirstGroup(["fictional"],key,"fingerprint",Date.now()+100000,true)).toBe(false);
 expect(await myDispatchJobs(key)).toEqual([]);
 expect(await dispatchSettings()).toBeNull();
 expect(await testDispatch()).toBe(false);
 expect(await checkDeliveryStatus("fictional")).toBe(false);
 expect(await processDispatch()).toEqual({enabled:false});
 expect(m.tenant).not.toHaveBeenCalled();
 expect(m.send).not.toHaveBeenCalled();
 expect(m.provider).not.toHaveBeenCalled();
 expect(m.db).not.toHaveBeenCalled();
});

it("preserves the ordinary approved stage/prod runtime classification",()=>{
 for(const [APP_ENV,SCE_DATA_ENVIRONMENT] of [["stage","STAGE"],["prod","PRODUCTION"]]){
  const env={NODE_ENV:"production",VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",APP_ENV,SCE_DATA_ENVIRONMENT};
  expect(isConsentLiveEnvironment(env)).toBe(true);
  expect(inspectConsentReleaseConfiguration(env,"fictional").deploymentSupported).toBe(true);
 }
});
