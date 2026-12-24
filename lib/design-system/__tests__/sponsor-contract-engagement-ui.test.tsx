// @vitest-environment jsdom
import { cleanup,fireEvent,render,screen } from "@testing-library/react";
import { expect,it,vi } from "vitest";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("@/lib/sponsoring/engagements/actions",()=>({changeDeal:vi.fn(),previewDealInvoice:vi.fn()}));
import { EngagementDesk } from "@/components/admin/sponsoring/EngagementDesk";
import type {SponsorContractRow} from "@/components/admin/sponsoring/SponsorContractsSection";
const contract:SponsorContractRow={id:"contract",status:"ACTIVE",startDate:"2026-01-01",endDate:"2028-12-31",cancellationNoticeDays:null,internalNotes:null};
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
 expect(Array.from((choice as HTMLSelectElement).options).some(o=>o.value==="open")).toBe(true);
 cleanup();
});
it("auto-selects the single contract with a finite end date",()=>{
 render(<EngagementDesk manage sponsorId="synthetic" deals={[]} day="2026-12-23" contracts={[contract]}/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 expect((screen.getByRole("combobox",{name:"Vertrag"}) as HTMLSelectElement).value).toBe("contract");
 expect((screen.getByRole("textbox",{name:/Vertragsende inkl/}) as HTMLInputElement).value).toContain("2028");
 cleanup();
});

it("only enables annual billing for an ongoing contract covering two annual dates and clears it during contract changes",()=>{
 const short={...contract,id:"cup",endDate:"2027-01-31"};
 render(<EngagementDesk manage sponsorId="synthetic" deals={[]} day="2026-12-23" contracts={[contract,short,{...contract,id:"paused",status:"PAUSED"}]}/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 const choice=screen.getByRole("combobox",{name:"Vertrag"});
 const interval=screen.getByRole("combobox",{name:/^Abrechnung(?:\s|$)/}) as HTMLSelectElement;
 const year=interval.querySelector("option[value=year]") as HTMLOptionElement;
 const auto=interval.querySelector("option[value=auto]") as HTMLOptionElement;
 expect(year.disabled).toBe(true);expect(auto.disabled).toBe(true);
 fireEvent.change(choice,{target:{value:"contract"}});
 fireEvent.change(screen.getByLabelText("Erste Rechnungsanforderung"),{target:{value:"2027-01-01"}});
 expect(year.disabled).toBe(false);expect(auto.disabled).toBe(false);
 fireEvent.change(interval,{target:{value:"auto"}});
 expect(interval.value).toBe("auto");
 fireEvent.change(choice,{target:{value:"cup"}});
 expect(interval.value).toBe("once");expect(year.disabled).toBe(true);expect(auto.disabled).toBe(true);
 fireEvent.change(choice,{target:{value:"paused"}});
 expect(year.disabled).toBe(true);
 fireEvent.change(choice,{target:{value:"contract"}});
 expect(interval.value).toBe("once");
 cleanup();
});

it("accepts an event instead of a contract for a one-time invoice, with annual choices locked",()=>{
 render(<EngagementDesk manage sponsorId="synthetic" deals={[]} day="2026-12-23" contracts={[]} events={[{id:"cup",title:"BGV-Cup 2027"}]}/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 const save=screen.getByRole("button",{name:"Engagement speichern"}) as HTMLButtonElement;
 expect(save.disabled).toBe(true);
 fireEvent.change(screen.getByRole("combobox",{name:"Zuordnung / Anlass"}),{target:{value:"cup"}});
 expect(save.disabled).toBe(false);
 const interval=screen.getByRole("combobox",{name:/^Abrechnung(?:\s|$)/}) as HTMLSelectElement;
 expect((interval.querySelector("option[value=year]") as HTMLOptionElement).disabled).toBe(true);
 expect((interval.querySelector("option[value=auto]") as HTMLOptionElement).disabled).toBe(true);
 cleanup();
});

const previous={
 id:"previous",sponsorId:"synthetic",title:"Business Club Saison 26/27",amountMinor:75035,
 costCenter:"BC",benefit:"Bandenwerbung",sponsor:{name:"Beispiel",status:"ACTIVE"},
 annual:true,automatic:true,contractId:"old",firstOn:"2025-01-01",endOn:"2026-01-01",
 eventId:"old-cup",event:null,requests:[],display:false,
};
it("only offers distinct valid positions for the same active sponsor, and never to readers",async()=>{
 const deals=[previous,{...previous,id:"duplicate"},{...previous,id:"other",sponsorId:"other",title:"Other club"},
   {...previous,id:"inactive",title:"Archive",sponsor:{name:"Archived",status:"INACTIVE"}},
   {...previous,id:"invalid",amountMinor:0}];
 const view=render(<EngagementDesk sponsorId="synthetic" deals={deals} day="2026-12-23"/>);
 expect(screen.queryByText("Bisherige Position dieses Sponsors")).toBeNull();
 view.rerender(<EngagementDesk manage sponsorId="synthetic" deals={deals} day="2026-12-23"/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 const select=await screen.findByRole("combobox",{name:/Bisherige Position/}) as HTMLSelectElement;
 expect(Array.from(select.options).map(o=>o.value)).toEqual(["","previous"]);
 cleanup();
});
it("copies editable position fields without inheriting contracts, events, dates, automatic requests or invoice state",async()=>{
 const simulate=vi.fn(async()=>({error:"fixture"}));
 render(<EngagementDesk manage simulate={simulate} sponsorId="synthetic" deals={[previous]} day="2026-12-23"
  events={[{id:"cup",title:"Anlass"}]} contracts={[contract,{...contract,id:"second"}]}/>);
 (screen.getByText("+ Engagement hinzufügen").closest("details") as HTMLDetailsElement).open=true;
 const select=await screen.findByRole("combobox",{name:/Bisherige Position/});
 const save=screen.getByRole("button",{name:"Engagement speichern"}) as HTMLButtonElement;
 const amount=screen.getByLabelText("Betrag pro Rechnung · CHF") as HTMLInputElement;
 const interval=screen.getByRole("combobox",{name:/^Abrechnung(?:\s|$)/}) as HTMLSelectElement;
 const change=(element:HTMLElement,value:string)=>fireEvent.change(element,{target:{value}});
 change(select,"previous");
 expect(amount.value).toBe("");
 fireEvent.click(screen.getByRole("button",{name:"Position übernehmen"}));
 expect(document.activeElement).toBe(amount);
 expect(amount.value).toBe("750.35");
 expect(save.disabled).toBe(true);
 expect(interval.value).toBe("once");
 expect((screen.getByLabelText("Erste Rechnungsanforderung") as HTMLInputElement).value).toBe("");
 expect((screen.getByRole("combobox",{name:"Vertrag"}) as HTMLSelectElement).value).toBe("");
 expect((screen.getByRole("combobox",{name:"Zuordnung / Anlass"}) as HTMLSelectElement).value).toBe("");
 change(screen.getByRole("combobox",{name:"Vertrag"}),"contract");
 change(screen.getByLabelText("Erste Rechnungsanforderung"),"2027-01-01");
 change(interval,"auto");
 expect(interval.value).toBe("auto");
 change(amount,"821.40");
 change(select,"previous");
 expect(save.disabled).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Auswahl aufheben"}));
 expect(document.activeElement).toBe(select);
 expect(interval.value).toBe("auto");
 expect(amount.value).toBe("821.40");
 change(select,"previous");
 fireEvent.click(screen.getByRole("button",{name:"Vier Felder ersetzen"}));
 expect(interval.value).toBe("once");
 fireEvent.click(screen.getByRole("button",{name:"Felder wiederherstellen"}));
 expect(amount.value).toBe("821.40");
 expect(interval.value).toBe("once");
 expect(previous.amountMinor).toBe(75035);
 expect(simulate).not.toHaveBeenCalled();
 cleanup();
});
