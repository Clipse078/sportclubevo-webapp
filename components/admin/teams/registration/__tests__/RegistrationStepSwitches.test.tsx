/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it } from "vitest";
import StepPublication from "../StepPublication";
import StepSeasonAndOrgUnit from "../StepSeasonAndOrgUnit";
import type { EligibleOrgUnit, EligibleSeason } from "../types";

it("uses canonical publication switches, independent flags and keyboard descriptions",async()=>{
  function Form(){const [website,setWebsite]=useState(false),[info,setInfo]=useState(true);return <StepPublication websiteVisible={website} infoboardVisible={info} onWebsiteVisibleChange={setWebsite} onInfoboardVisibleChange={setInfo}/>;}
  const user=userEvent.setup();render(<Form/>);
  const web=screen.getByRole("switch",{name:"Auf der Website anzeigen"}), info=screen.getByRole("switch",{name:"Auf dem Infoboard anzeigen"});
  expect(web).toHaveAttribute("aria-checked","false");expect(info).toHaveAttribute("aria-checked","true");
  web.focus();await user.keyboard(" ");await user.click(info);
  expect(web).toHaveAttribute("aria-checked","true");expect(info).toHaveAttribute("aria-checked","false");
  expect(web).toHaveAccessibleDescription("Das Team kann auf der öffentlichen Vereinswebsite angezeigt werden.");
  expect(screen.queryByRole("checkbox")).toBeNull();
});
it("keeps independent organisation switches and explicit primary changes separate",async()=>{
  const seasons:EligibleSeason[]=[{id:"s1",key:"2026",name:"2026/27",isActive:true,startDate:"2026-07-01",endDate:"2027-06-30",lifecycleStatus:"ONGOING",lifecycleStatusLabel:"Laufend"}];
  const orgUnits:EligibleOrgUnit[]=[{id:"a",name:"Junioren",key:"A",type:"DEPARTMENT",status:"ACTIVE"},{id:"b",name:"Senioren",key:"B",type:"DEPARTMENT",status:"ACTIVE"}];
  function Form(){const [selected,setSelected]=useState<string[]>(["a"]);return <StepSeasonAndOrgUnit seasons={seasons} orgUnits={orgUnits} selectedSeasonId="s1" selectedOrgUnitIds={selected} onSeasonChange={()=>{}} onOrgUnitToggle={id=>setSelected(previous=>previous.includes(id)?previous.filter(x=>x!==id):[...previous,id])} onPrimaryChange={id=>setSelected(previous=>[id,...previous.filter(x=>x!==id)])} loading={false}/>;}
  const user=userEvent.setup();render(<Form/>);const a=screen.getByRole("switch",{name:"Junioren"}),b=screen.getByRole("switch",{name:"Senioren"});
  expect(a).toHaveAttribute("aria-checked","true");expect(b).toHaveAttribute("aria-checked","false");
  b.focus();await user.keyboard(" ");expect(b).toHaveAttribute("aria-checked","true");
  await user.click(screen.getByRole("button",{name:"Senioren als primär festlegen"}));
  expect(a).toHaveAttribute("aria-checked","true");expect(b).toHaveAttribute("aria-checked","true");
  expect(b).toHaveAccessibleDescription("Primär");
  await user.click(a);expect(a).toHaveAttribute("aria-checked","false");expect(b).toHaveAttribute("aria-checked","true");
  expect(screen.queryByRole("checkbox")).toBeNull();
});
