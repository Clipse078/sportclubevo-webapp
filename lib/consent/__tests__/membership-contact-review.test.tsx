// @vitest-environment jsdom
import {it,expect,vi,afterEach} from "vitest";
import {render,screen,cleanup,fireEvent} from "@testing-library/react";
import {MembershipContactReview} from "@/components/consent/MembershipContactReview";
import {reviewConsentContactBatch,applyConsentCsvRoutingBatch} from "@/app/(admin)/dashboard/persons/consent-contact-review-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-contact-review-actions",()=>({reviewConsentContactBatch:vi.fn(),applyConsentCsvRoutingBatch:vi.fn(),readConsentRetentionInventory:vi.fn()}));
afterEach(()=>{cleanup();vi.resetAllMocks()});
it("does not perform authorization-dependent reads or show technical inventory to other users",()=>{
 render(<MembershipContactReview entries={[{id:"1",name:"Example",inScope:true}]} tenantId="fixture"/>);
 expect(screen.getByRole("group",{name:"1 Mitglieder im Versandumfang"})).toBeTruthy();
 expect(screen.queryByText("Aufbewahrung (IT-Administration)")).toBeNull();
 expect(reviewConsentContactBatch).not.toHaveBeenCalled();
});
it("partitions scope and leaves read-only pending routes untouched",async()=>{
 const entries=[{id:"1",name:"Allowed",inScope:true},{id:"2",name:"Missing",inScope:true},{id:"3",name:"Pending",inScope:true},{id:"4",name:"Excluded",inScope:false}];
 vi.mocked(reviewConsentContactBatch).mockResolvedValue({ok:true,rows:[{id:"1",group:"Eigene E-Mail vorhanden",review:false,eligibility:"ROUTE_READY"},{id:"2",group:"Elternkontakt prüfen",review:true,eligibility:"ROUTE_HELD",holdReason:"CONTACT_MISSING"},{id:"3",group:"CSV-Elternkontakt vorhanden",review:false,eligibility:"CSV_ROUTE_PENDING"},{id:"4",group:"Eigene E-Mail vorhanden",review:false,eligibility:"IMPORT_ONLY"}]});
 render(<MembershipContactReview entries={entries} tenantId="fixture" canBulkReview/>);
 await screen.findByRole("group",{name:"1 Versandbereit"});
 expect(screen.getByRole("group",{name:"3 Mitglieder im Versandumfang"})).toBeTruthy();
 expect(screen.getByRole("group",{name:"2 Nicht versandbereit"})).toBeTruthy();
 expect(screen.getByText("1 weitere Personen nicht im Versandumfang.")).toBeTruthy();
 expect(applyConsentCsvRoutingBatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Nicht versandbereite Kontakte anzeigen (2)"}));
 expect(screen.getByText("Eltern-E-Mail fehlt")).toBeTruthy();
 fireEvent.change(screen.getByRole("searchbox",{name:"Mitglied suchen"}),{target:{value:"Missing"}});
 expect(screen.queryByText("Pending")).toBeNull();
});
