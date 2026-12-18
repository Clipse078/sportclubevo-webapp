// @vitest-environment jsdom
import {renderToStaticMarkup} from "react-dom/server";
import {StrictMode} from "react";
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,cleanup} from "@testing-library/react";
import {ConsentInvitationEntry} from "@/components/consent/ConsentInvitationEntry";
import {POST} from "@/app/api/public/consent/[tenantId]/route";
import {handleConfiguredConsentRoute} from "@/lib/consent/public-runtime";
vi.mock("@/lib/consent/public-runtime",()=>({handleConfiguredConsentRoute:vi.fn(async()=>new Response("unavailable",{status:503}))}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();window.history.replaceState({},"","/");});
it("does not tell valid invitees their link has expired before hydration",()=>{
 const html=renderToStaticMarkup(<ConsentInvitationEntry tenantId="sce-consent-test-ui"/>);
 expect(html).toContain("Wird geladen");
 expect(html).not.toContain("Freigabelink nicht verfügbar");
});
it("entry consumes the fragment once under StrictMode and keeps it out of URLs and browser storage",async()=>{
 const browser=(globalThis as unknown as {jsdom:{window:Window}}).jsdom.window;
 vi.stubGlobal("localStorage",browser.localStorage);vi.stubGlobal("sessionStorage",browser.sessionStorage);
 browser.localStorage.clear();browser.sessionStorage.clear();
 const token="A".repeat(43),fetcher=vi.fn(async()=>Response.json({ok:true,state:{stage:"EMAIL_REQUIRED"}}));
 vi.stubGlobal("fetch",fetcher);window.history.replaceState({},"","/public/consent/sce-consent-test-ui#token="+token);
 render(<StrictMode><ConsentInvitationEntry tenantId="sce-consent-test-ui"/></StrictMode>);
 await screen.findByRole("button",{name:"Code anfordern"});
 expect(window.location.hash).toBe("");expect(window.location.search).toBe("");
 for(const [url,options] of fetcher.mock.calls as unknown as [string,RequestInit][]){
  expect(url).toBe(window.location.origin+"/api/public/consent/sce-consent-test-ui");expect(url).not.toContain(token);
  expect(JSON.parse(options.body as string)).toEqual({action:"state",token});expect(options.credentials).toBe("same-origin");
 }
 expect(JSON.stringify(browser.localStorage)).not.toContain(token);expect(JSON.stringify(browser.sessionStorage)).not.toContain(token);
});
it.each(["","#token=short"])("shows a private error without a public request for an invalid fragment %s",async fragment=>{
 window.history.replaceState({},"","/public/consent/sce-consent-test-ui"+fragment);
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 render(<ConsentInvitationEntry tenantId="sce-consent-test-ui"/>);
 await screen.findByRole("heading",{name:"Freigabelink nicht verfügbar"});
 expect(fetcher).not.toHaveBeenCalled();
});
it("registered POST awaits tenant routing and delegates the original request unchanged",async()=>{
 const request=new Request("https://club.example/api/public/consent/sce-consent-test-route",{method:"POST",body:"{}"});
 const response=await POST(request,{params:Promise.resolve({tenantId:"sce-consent-test-route"})});
 expect(response.status).toBe(503);expect(handleConfiguredConsentRoute).toHaveBeenCalledWith(request,"sce-consent-test-route");
});
