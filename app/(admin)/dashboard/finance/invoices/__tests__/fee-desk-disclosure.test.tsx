// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeeDesk } from "../FeeDesk";
import type { Contact } from "@/lib/finance/invoicing/model";
import type { Tariff } from "@/lib/finance/invoicing/pricing";

afterEach(cleanup);
const people:Contact[]=Array.from({length:120},(_,i)=>({
 key:"member:fixture-"+i,name:"Fixture "+String(i+1).padStart(3,"0"),street:"Fixtureweg",houseNumber:"1",
 postalCode:"4000",city:"Basel",countryCode:"CH",email:"",age:30,groupLabels:["Adults"],
}));
const rules:Tariff[]=[{
 name:"Adult fee",kind:"Grundbeitrag",group:"Adults",cycle:"Saison",amountMinor:6000,discount:0,category:"",team:"",min:null,max:null,
}];
function fixture(){
 const prepare=vi.fn();
 const props={people,rows:[],rules,season:"2026/27",day:"2026-12-31",due:"2027-01-15",dirty:false,
 prepare,family:vi.fn(),setup:vi.fn(),manual:vi.fn(),list:vi.fn()};
 return {prepare,props};
}
function toggle(group:HTMLDetailsElement,open:boolean){
 group.open=open;
 fireEvent(group,new Event("toggle"));
}
describe("fee desk bounded native disclosure",()=>{
 it("does not render the 120 member rows in initial SSR but retains complete totals",()=>{
  const {props}=fixture();
  const html=renderToString(<FeeDesk {...props}/>);
  expect(html).not.toContain("data-fee-member");
  expect(html).not.toContain("Fixture 120");
  expect(new DOMParser().parseFromString(html,"text/html").body.textContent).toContain("120 QR-Rechnungen prüfen");
 });
 it("mounts 50 rows per expanded group, exposes further members and retains selection across close/reopen",async()=>{
  const {props,prepare}=fixture();
  const ui=render(<FeeDesk {...props}/>);
  const group=ui.container.querySelector<HTMLDetailsElement>("details[data-fee-group]");
  if(!group)throw Error("Fee group absent");
  expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(0);
  expect(ui.getByRole("button",{name:/120 QR-Rechnungen prüfen/})).toBeInTheDocument();
  toggle(group,true);
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(50));
  fireEvent.click(within(group).getByRole("switch",{name:"Fixture 001"}));
  expect(ui.getByRole("button",{name:/119 QR-Rechnungen prüfen/})).toBeInTheDocument();
  fireEvent.click(within(group).getByRole("button",{name:"Weitere Personen in Adult fee anzeigen"}));
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(100));
  expect(document.activeElement).toHaveAttribute("data-fee-member","member:fixture-50");
  fireEvent.click(within(group).getByRole("button",{name:"Weitere Personen in Adult fee anzeigen"}));
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(120));
  expect(document.activeElement).toHaveAttribute("data-fee-member","member:fixture-100");
  toggle(group,false);
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(0));
  toggle(group,true);
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(120));
  expect(within(group).getByRole("switch",{name:"Fixture 001"})).not.toBeChecked();
  fireEvent.click(ui.getByRole("button",{name:/119 QR-Rechnungen prüfen/}));
  expect(prepare).toHaveBeenCalledWith(people.slice(1),expect.objectContaining({service:"2026/27"}));
 });
 it("searches all group members before pagination and group switch operates on the full visible selection",async()=>{
  const {props,prepare}=fixture();
  const ui=render(<FeeDesk {...props}/>);
  const group=ui.container.querySelector<HTMLDetailsElement>("details[data-fee-group]")!;
  toggle(group,true);
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(50));
  fireEvent.change(ui.getByRole("searchbox",{name:"Name oder Beitrag"}),{target:{value:"Fixture 120"}});
  await waitFor(()=>expect(group.querySelectorAll("[data-fee-member]")).toHaveLength(1));
  expect(within(group).getByText("Fixture 120")).toBeInTheDocument();
  fireEvent.change(ui.getByRole("searchbox",{name:"Name oder Beitrag"}),{target:{value:""}});
  fireEvent.click(within(group).getByRole("switch",{name:"Adult fee auswählen"}));
  expect(ui.getByText("Keine Rechnungen ausgewählt.")).toBeInTheDocument();
  fireEvent.click(within(group).getByRole("switch",{name:"Adult fee auswählen"}));
  fireEvent.click(ui.getByRole("button",{name:/120 QR-Rechnungen prüfen/}));
  expect(prepare).toHaveBeenCalledWith(people,expect.objectContaining({service:"2026/27"}));
 });
});
