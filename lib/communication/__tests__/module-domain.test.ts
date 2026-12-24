import {afterEach,expect,it,vi} from "vitest";
import {prepareSendingDomain} from "../module-domain";
vi.mock("@/lib/server/external-side-effect-policy",()=>({isExternalSideEffectConfigured:()=>true}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it("never provisions without the dedicated key or with an invalid hostname",async()=>{
  const request=vi.fn();vi.stubGlobal("fetch",request);
  vi.stubEnv("SCE_RESEND_DOMAIN_KEY","");
  await prepareSendingDomain("club.example");
  vi.stubEnv("SCE_RESEND_DOMAIN_KEY","synthetic");
  await prepareSendingDomain("other.example/path");
  expect(request).not.toHaveBeenCalled();
});
it("creates sending only and never recommends a root MX or exposes unrelated domains",async()=>{
  const request=vi.fn().mockResolvedValueOnce(Response.json({data:[{name:"other.example"}],has_more:false}))
    .mockResolvedValueOnce(Response.json({name:"club.example",records:[
      {type:"MX",name:"@",value:"inbound",record:"Receiving"},
      {type:"TXT",name:"send",value:"spf",record:"SPF"}]}));
  vi.stubGlobal("fetch",request);vi.stubEnv("SCE_RESEND_DOMAIN_KEY","synthetic");
  const result=await prepareSendingDomain("club.example");
  expect(result).toMatchObject({state:"RECORDS",records:[{name:"send.club.example",value:"spf"}]});
  expect(JSON.parse(request.mock.calls[1]![1].body).capabilities).toEqual({sending:"enabled",receiving:"disabled"});
});
