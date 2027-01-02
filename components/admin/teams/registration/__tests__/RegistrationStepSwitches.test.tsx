/** @vitest-environment jsdom */
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import StepPublication from "../StepPublication";
import TeamRegistrationWorkspace from "../TeamRegistrationWorkspace";
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn(),refresh:vi.fn()})}));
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


const initialRegistration = {
  seasons:[{id:"current",key:"2026",name:"2026/27",isActive:true,startDate:"2026-07-01",endDate:"2027-06-30",lifecycleStatus:"ONGOING",lifecycleStatusLabel:"Laufend"}],
  orgUnits:[{id:"a",name:"Junioren",key:"A",type:"DEPARTMENT",status:"ACTIVE"}],
  existingTeams:[],eligibleCompetitions:[],unmappedFederationTeams:[],tenantConfig:{websiteEnabled:true,sportCategory:null},organisationDefaults:null,
};
it("uses authorised initial choices immediately, with active season and no hydration GET",async()=>{
  const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
  try{
    render(<TeamRegistrationWorkspace initialData={initialRegistration}/>);
    expect(screen.getByLabelText("Teamname *")).toBeEnabled();
    expect(screen.getByRole("combobox",{name:"Saison *"})).toHaveValue("current");
    expect(screen.getByRole("option",{name:"Junioren"})).toBeTruthy();
    expect(screen.getByRole("switch",{name:"Website sichtbar"})).toBeDisabled();
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.setup().type(screen.getByLabelText("Teamname *"),"Synthetic");
    expect(screen.getByLabelText("Teamname *")).toHaveValue("Synthetic");
    expect(screen.getByRole("button",{name:"Entwurf speichern"})).toBeDisabled();
    await userEvent.setup().selectOptions(screen.getByRole("combobox",{name:"Organisationseinheit hinzufügen"}),"a");
    expect(screen.getAllByRole("button",{name:"Entwurf speichern"})).toHaveLength(1);
    expect(screen.getByRole("button",{name:"Entwurf speichern"})).toBeEnabled();
    expect(screen.getByRole("button",{name:"Entwurf speichern"}).className).toContain("max-md:scroll-mb-[calc(var(--sce-mobile-bottom-nav-height,3.75rem)+env(safe-area-inset-bottom,0px)+1rem)]");
    expect(screen.getByText("Primärorganisation",{exact:true}).parentElement).toHaveTextContent("Junioren");
    expect(fetchMock).not.toHaveBeenCalled();
  }finally{cleanup();vi.unstubAllGlobals();}
});
it("does not silently retry a failed initial read; explicit retry uses the same guarded API",async()=>{
  const fetchMock=vi.fn().mockResolvedValue({ok:true,json:async()=>initialRegistration});vi.stubGlobal("fetch",fetchMock);
  try{
    render(<TeamRegistrationWorkspace initialData={null} initialError="Registrierungsdaten nicht verfügbar."/>);
    expect(screen.getByRole("alert")).toHaveTextContent("Registrierungsdaten nicht verfügbar.");
    expect(screen.queryByLabelText("Teamname *")).toBeNull();expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button",{name:"Neu laden"}));
    expect(await screen.findByLabelText("Teamname *")).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/teams/register-eligible-data",expect.objectContaining({cache:"no-store"}));
    expect(screen.getByRole("combobox",{name:"Saison *"})).toHaveValue("current");
  }finally{cleanup();vi.unstubAllGlobals();}
});
