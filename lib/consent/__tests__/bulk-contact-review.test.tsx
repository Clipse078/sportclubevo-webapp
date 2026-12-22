// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {MembershipContactReview} from "@/components/consent/MembershipContactReview";
import {reviewConsentContactBatch,applyConsentCsvRoutingBatch} from "@/app/(admin)/dashboard/persons/consent-contact-review-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-contact-review-actions",()=>({reviewConsentContactBatch:vi.fn(),applyConsentCsvRoutingBatch:vi.fn(),readConsentRetentionInventory:vi.fn()}));
const entries=Array.from({length:51},(_,i)=>({id:"fixture-"+i,name:"Beispiel "+i,group:"Eigene E-Mail vorhanden",review:false}));
const response=(ids:string[])=>({ok:true as const,rows:ids.map(id=>({id,group:id==="fixture-50"?"Eigene E-Mail fehlt":"Eigene E-Mail vorhanden",review:id==="fixture-50",eligibility:"IMPORT_ONLY" as const}))});
afterEach(()=>{cleanup();vi.resetAllMocks()});
it("reviews all matches, not just the visible page, and shows fresh exceptions",async()=>{
 vi.mocked(reviewConsentContactBatch).mockImplementation(async(_tenant,ids)=>response(ids as string[]));
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 expect(reviewConsentContactBatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Kontakte prüfen (51)"}));
 expect(await screen.findByText("51 von 51 geprüft · Abgeschlossen")).toBeTruthy();
 expect(vi.mocked(reviewConsentContactBatch).mock.calls.map(call=>(call[1] as string[]).length)).toEqual([25,25,1]);
 fireEvent.click(screen.getByRole("button",{name:"Offene Angaben anzeigen"}));
 expect(screen.getByText("Beispiel 50")).toBeTruthy();
 expect(screen.queryByText("Beispiel 0")).toBeNull();
 expect(screen.queryByRole("button",{name:/Einladungen vorbereiten|versenden/i})).toBeNull();
});
it("resumes only the uncompleted groups after a read failure",async()=>{
 vi.mocked(reviewConsentContactBatch).mockImplementationOnce(async(_tenant,ids)=>response(ids as string[])).mockResolvedValueOnce({ok:false,reason:"RETRY"}).mockImplementation(async(_tenant,ids)=>response(ids as string[]));
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 fireEvent.click(screen.getByRole("button",{name:"Kontakte prüfen (51)"}));
 expect(await screen.findByText("25 von 51 geprüft · Unterbrochen")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Offene Gruppen fortsetzen (26)"}));
 expect(await screen.findByText("51 von 51 geprüft · Abgeschlossen")).toBeTruthy();
 expect(vi.mocked(reviewConsentContactBatch).mock.calls.map(call=>(call[1] as string[])[0])).toEqual(["fixture-0","fixture-25","fixture-25","fixture-50"]);
});
it("filters the selected scope and stops on a denied group",async()=>{
 vi.mocked(reviewConsentContactBatch).mockResolvedValue({ok:false,reason:"DENIED"});
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 fireEvent.change(screen.getByRole("searchbox",{name:"Mitglied suchen"}),{target:{value:"Beispiel 1"}});
 fireEvent.click(screen.getByRole("button",{name:"Kontakte prüfen (11)"}));
 await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Prüfung gestoppt"));
 expect(reviewConsentContactBatch).toHaveBeenCalledTimes(1);
 expect(screen.queryByRole("button",{name:/Offene Gruppen fortsetzen/})).toBeNull();
});
it("does not show bulk controls without campaign access",()=>{
 render(<MembershipContactReview entries={entries} tenantId="fixture"/>);
 expect(screen.queryByRole("button",{name:/Kontakte prüfen \(/})).toBeNull();
 expect(reviewConsentContactBatch).not.toHaveBeenCalled();
});

it("applies reviewed CSV contacts only after the explicit routing-only action",async()=>{
 vi.mocked(reviewConsentContactBatch).mockImplementation(async(_tenant,ids)=>({ok:true,rows:(ids as string[]).map(id=>({id,group:"CSV-Elternkontakt vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"}))}));
 vi.mocked(applyConsentCsvRoutingBatch).mockImplementation(async(_tenant,ids)=>({ok:true,rows:(ids as string[]).map(id=>({id,group:"Elternkontakt verknüpft",review:false,eligibility:"ROUTE_READY"}))}));
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 fireEvent.click(screen.getByRole("button",{name:"Kontakte prüfen (51)"}));
 expect(await screen.findByText("51 von 51 geprüft · Abgeschlossen")).toBeTruthy();
 expect(applyConsentCsvRoutingBatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Eindeutige CSV-Antwortkontakte übernehmen (kein Versand)"}));
 expect(await screen.findByText("51 von 51 geprüft · Abgeschlossen")).toBeTruthy();
 expect(vi.mocked(applyConsentCsvRoutingBatch).mock.calls.map(call=>[(call[1] as string[]).length,call[2]])).toEqual([[25,true],[25,true],[1,true]]);
});
