// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen } from "@testing-library/react";
import { expect,it,vi } from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("@/lib/sponsoring/engagements/actions",()=>({changeDeal:vi.fn(),previewDealInvoice:vi.fn()}));
import { EngagementDesk } from "@/components/admin/sponsoring/EngagementDesk";
import type {SponsorContractRow} from "@/components/admin/sponsoring/SponsorContractsSection";
const contract:SponsorContractRow={id:"contract",status:"ACTIVE",startDate:"2027-01-01",endDate:"2028-12-31",cancellationNoticeDays:null,internalNotes:null};
it("shows a read-only date sourced from the selected contract, not custom input",()=>{
 render(<EngagementDesk manage sponsorId="synthetic" deals={[]} day="2026-12-23" contracts={[contract,{...contract,id:"other",endDate:"2029-12-31"},{...contract,id:"open",endDate:null}]}/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 const choice=screen.getByRole("combobox",{name:"Vertrag"});
 const end=screen.getByRole("textbox",{name:/Vertragsende inkl/}) as HTMLInputElement;
 expect(end.readOnly).toBe(true);
 expect(end.value).toBe("—");
 expect((screen.getByRole("button",{name:"Engagement speichern"}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.change(choice,{target:{value:"contract"}});
 expect(end.value).toContain("2028");
 expect((screen.getByRole("button",{name:"Engagement speichern"}) as HTMLButtonElement).disabled).toBe(false);
 expect(Array.from((choice as HTMLSelectElement).options).some(o=>o.value==="open")).toBe(false);
 cleanup();
});
it("auto-selects the single contract with a finite end date",()=>{
 render(<EngagementDesk manage sponsorId="synthetic" deals={[]} day="2026-12-23" contracts={[contract]}/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 expect((screen.getByRole("combobox",{name:"Vertrag"}) as HTMLSelectElement).value).toBe("contract");
 expect((screen.getByRole("textbox",{name:/Vertragsende inkl/}) as HTMLInputElement).value).toContain("2028");
 cleanup();
});
