// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {MembershipContactReview} from "@/components/consent/MembershipContactReview";
import {reviewConsentContactBatch,applyConsentCsvRoutingBatch} from "@/app/(admin)/dashboard/persons/consent-contact-review-actions";
import type {ContactBatchResponse} from "@/lib/consent/bulk-contact-review";
vi.mock("@/app/(admin)/dashboard/persons/consent-contact-review-actions",()=>({reviewConsentContactBatch:vi.fn(),applyConsentCsvRoutingBatch:vi.fn(),readConsentRetentionInventory:vi.fn()}));
const entries=Array.from({length:51},(_,i)=>({id:"fixture-"+i,name:"Beispiel "+i,inScope:true}));
const response=(ids:string[]):ContactBatchResponse=>({ok:true,rows:ids.map(id=>({id,group:id==="fixture-50"?"Eigene E-Mail fehlt":"Eigene E-Mail vorhanden",review:id==="fixture-50",eligibility:id==="fixture-50"?"ROUTE_HELD":"ROUTE_READY",...(id==="fixture-50"?{holdReason:"CONTACT_MISSING" as const}:{})}))});
afterEach(()=>{cleanup();vi.resetAllMocks()});
it("loads automatically in bounded groups, hides technical statuses and shows only actual exceptions",async()=>{
 vi.mocked(reviewConsentContactBatch).mockImplementation(async(_tenant,ids)=>response(ids as string[]));
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 expect(screen.getByRole("group",{name:"Versandbereit · wird ermittelt"})).toBeTruthy();
 expect(await screen.findByRole("group",{name:"50 Versandbereit"})).toBeTruthy();
 expect(vi.mocked(reviewConsentContactBatch).mock.calls.map(call=>(call[1] as string[]).length)).toEqual([25,25,1]);
 expect(screen.queryByText("Beispiel 50")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Nicht versandbereite Kontakte anzeigen (1)"}));
 expect(screen.getByText("Beispiel 50")).toBeTruthy();
 expect(screen.getByText("E-Mail fehlt")).toBeTruthy();
 expect(screen.queryByText("Beispiel 0")).toBeNull();
 expect(screen.queryByRole("button",{name:/Einladungen vorbereiten|versenden/i})).toBeNull();
 expect(screen.queryByText("Noch nicht geprüft")).toBeNull();
});
it("resumes only incomplete groups when a read fails",async()=>{
 vi.mocked(reviewConsentContactBatch).mockImplementationOnce(async(_tenant,ids)=>response(ids as string[])).mockResolvedValueOnce({ok:false,reason:"RETRY"}).mockImplementation(async(_tenant,ids)=>response(ids as string[]));
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 const retry=await screen.findByRole("button",{name:"Erneut laden"});
 expect(screen.getByRole("group",{name:"Versandbereit · wird ermittelt"})).toBeTruthy();
 fireEvent.click(retry);
 await screen.findByRole("group",{name:"50 Versandbereit"});
 expect(vi.mocked(reviewConsentContactBatch).mock.calls.map(call=>(call[1] as string[])[0])).toEqual(["fixture-0","fixture-25","fixture-25","fixture-50"]);
});
it("denial stops the run without changing routes",async()=>{
 vi.mocked(reviewConsentContactBatch).mockResolvedValue({ok:false,reason:"DENIED"});
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview canSyncCsvRoutes/>);
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Berechtigung fehlt"));
 expect(reviewConsentContactBatch).toHaveBeenCalledTimes(1);
 expect(applyConsentCsvRoutingBatch).not.toHaveBeenCalled();
});
it("only resolves pending routes for authorized writers",async()=>{
 vi.mocked(reviewConsentContactBatch).mockImplementation(async(_tenant,ids)=>({ok:true,rows:(ids as string[]).map(id=>({id,group:"CSV-Elternkontakt vorhanden",review:false,eligibility:id==="fixture-0"?"CSV_ROUTE_PENDING":"ROUTE_READY"}))}));
 vi.mocked(applyConsentCsvRoutingBatch).mockImplementation(async(_tenant,ids)=>({ok:true,rows:(ids as string[]).map(id=>({id,group:"Elternkontakt verknüpft",review:false,eligibility:"ROUTE_READY"}))}));
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview canSyncCsvRoutes/>);
 await screen.findByRole("group",{name:"51 Versandbereit"});
 expect(applyConsentCsvRoutingBatch).toHaveBeenCalledTimes(1);
 expect(applyConsentCsvRoutingBatch).toHaveBeenCalledWith("fixture",["fixture-0"],true);
});
it("never binds a mismatched read response",async()=>{
 vi.mocked(reviewConsentContactBatch).mockResolvedValue({ok:true,rows:[{id:"other-subject",group:"CSV-Elternkontakt vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"}]});
 render(<MembershipContactReview entries={entries.slice(0,1)} tenantId="fixture" canBulkReview canSyncCsvRoutes/>);
 await screen.findByRole("alert");
 expect(applyConsentCsvRoutingBatch).not.toHaveBeenCalled();
});
