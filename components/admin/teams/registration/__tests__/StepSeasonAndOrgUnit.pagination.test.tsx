// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import StepSeasonAndOrgUnit from "../StepSeasonAndOrgUnit";
import type { EligibleOrgUnit, EligibleSeason } from "../types";
afterEach(cleanup);
const units:EligibleOrgUnit[]=Array.from({length:30},(_,i)=>({
 id:"unit-"+(i+1),key:"fixture-"+(i+1),name:"Unit "+String(i+1).padStart(2,"0"),type:"TEAM",status:"ACTIVE",
}));
const seasons:EligibleSeason[]=[{
 id:"season",key:"2026-27",name:"2026/27",isActive:true,startDate:"2026-07-01",endDate:"2027-06-30",
 lifecycleStatus:"ONGOING",lifecycleStatusLabel:"Laufend",
}];
function Harness({initial=[]}:{initial?:string[]}){
 const [selected,setSelected]=useState(initial);
 return <StepSeasonAndOrgUnit seasons={seasons} orgUnits={units}
   selectedSeasonId="season" selectedOrgUnitIds={selected} onSeasonChange={()=>undefined}
   onOrgUnitToggle={id=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id])}
   onPrimaryChange={id=>setSelected(old=>[id,...old.filter(x=>x!==id)])} loading={false}/>;
}
describe("bounded organisation unit selection",()=>{
 it("limits initial server markup while retaining selected matching units",()=>{
   const html=renderToString(<Harness initial={["unit-30"]}/>);
   expect(html.match(/role="switch"/g)).toHaveLength(13);
   expect(html).toContain("Unit 30");
   expect(html).not.toContain("Unit 20");
 });
 it("selects any eligible unit through search, preserves it after clearing, and changes primary",async()=>{
   const ui=render(<Harness/>);
   const list=ui.getByRole("group",{name:"Organisationseinheiten",exact:true});
   expect(within(list).getAllByRole("switch")).toHaveLength(12);
   fireEvent.click(within(list).getByRole("switch",{name:"Unit 01"}));
   const search=ui.getByRole("searchbox",{name:"Organisationseinheiten filtern"});
   fireEvent.change(search,{target:{value:"Unit 30"}});
   expect(within(list).getAllByRole("switch")).toHaveLength(1);
   fireEvent.click(within(list).getByRole("switch",{name:"Unit 30"}));
   fireEvent.change(search,{target:{value:""}});
   expect(within(list).getAllByRole("switch")).toHaveLength(13);
   expect(within(list).getByRole("switch",{name:"Unit 30"})).toHaveAttribute("aria-checked","true");
   fireEvent.click(within(list).getByRole("button",{name:"Unit 30 als primär festlegen"}));
   expect(within(list).getByRole("switch",{name:"Unit 30"})).toHaveAttribute("aria-describedby","primary-unit-30");
   const show=ui.getByRole("button",{name:"Weitere Einheiten anzeigen"});
   fireEvent.click(show);
   await waitFor(()=>expect(within(list).getAllByRole("switch")).toHaveLength(25));
   expect(document.activeElement).toBe(within(list).getByRole("switch",{name:"Unit 13"}));
   fireEvent.click(ui.getByRole("button",{name:"Weitere Einheiten anzeigen"}));
   await waitFor(()=>expect(within(list).getAllByRole("switch")).toHaveLength(30));
   expect(document.activeElement).toBe(within(list).getByRole("switch",{name:"Unit 25"}));
   expect(ui.queryByRole("button",{name:"Weitere Einheiten anzeigen"})).not.toBeInTheDocument();
   expect(within(list).getByRole("switch",{name:"Unit 01"})).toHaveAttribute("aria-checked","true");
   expect(within(list).getByRole("switch",{name:"Unit 30"})).toHaveAttribute("aria-checked","true");
   expect(within(list).queryByRole("checkbox")).not.toBeInTheDocument();
 });
});
