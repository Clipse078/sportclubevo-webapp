// @vitest-environment jsdom
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render} from "@testing-library/react";
import type {RegisterData} from "@/lib/finance/invoicing/register";
import type {Row} from "@/lib/finance/invoicing/model";
import {PartyRegister} from "../PartyRegister";
import {saveRegister} from "../register-actions";

vi.mock("../register-actions",()=>({saveRegister:vi.fn()}));
afterEach(cleanup);

it("filters approvals by invoice date even when the same supplier has a paid bill in range",()=>{
  const initial = {
    parties:["Alpha","Beta"].map(name=>({id:name, name, email:"", supplier:true, archived:false})),
    bills:[
      {partyId:"Alpha", status:"PENDING", issuedOn:"2026-11-15", number:"OLD", dueOn:"2026-12-10"},
      {partyId:"Alpha", status:"PAID", issuedOn:"2026-12-05", number:"PAID", dueOn:"2026-12-06"},
      {partyId:"Beta", status:"PENDING", issuedOn:"2026-12-04", number:"NEW", dueOn:"2026-12-30"},
    ].map(bill=>({...bill, title:"Test", amountMinor:500, currency:"CHF"})),
  } as unknown as RegisterData;
  const ui=render(<PartyRegister day="2026-12-16" initial={initial} people={[]} rows={[]}
    tenantId="qa" role="suppliers" configured={false}/>);
  fireEvent.click(ui.getByText("Zur Freigabe"));
  expect(ui.getByText("Alpha")).toBeTruthy();
  fireEvent.click(ui.getByText("Dezember"));
  expect(ui.queryByText("Alpha")).toBeNull();
  expect(ui.getByText("Beta")).toBeTruthy();
  expect(ui.getByText(/1 von 1 angezeigt/)).toBeTruthy();
  expect(ui.getByText("Alle 2 Monate")).toBeTruthy();
  fireEvent.click(ui.getByRole("button",{name:"Alle anzeigen"}));
  expect(ui.getByText("Alpha")).toBeTruthy();
  expect(saveRegister).not.toHaveBeenCalled();
});

it("searches all 800 debtors, resets the displayed count and keeps earliest due dates first",()=>{
  const rows=Array.from({length:800},(_,i)=>({
    id:String(i), target:"manual:"+i, name:"Demo "+i, number:"QA-"+i, title:"Demo",
    email:"qa@example.invalid", status:"OPEN", issuedOn:"2026-12-01",
    dueOn:i===799?"2026-12-02":"2026-12-31", amountMinor:500,
  })) as Row[];
  const ui=render(<PartyRegister day="2026-12-16" initial={{parties:[],bills:[]}} people={[]} rows={rows}
    tenantId="qa" role="customers" configured={false}/>);
  expect(ui.getByText(/30 von 800 angezeigt/)).toBeTruthy();
  expect(ui.getAllByText(/^Demo /)[0].textContent).toBe("Demo 799");
  fireEvent.click(ui.getByText("Mehr anzeigen"));
  expect(ui.getByText(/80 von 800 angezeigt/)).toBeTruthy();
  fireEvent.change(ui.getByRole("searchbox"),{target:{value:" QA-789 "}});
  expect(ui.getByText("Demo 789")).toBeTruthy();
  expect(ui.getByText(/1 von 1 angezeigt/)).toBeTruthy();
  fireEvent.change(ui.getByRole("searchbox"),{target:{value:""}});
  expect(ui.getByText(/30 von 800 angezeigt/)).toBeTruthy();
  expect(saveRegister).not.toHaveBeenCalled();
});
