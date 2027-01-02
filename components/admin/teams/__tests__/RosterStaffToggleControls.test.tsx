// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TeamStaffPanel from "../TeamStaffPanel";
import SquadEditor from "../SquadEditor";
import type { StaffRow } from "@/lib/teams/staff";
import type { SquadMember } from "../TeamSquadManagementCard";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/shared/PeoplePicker", () => ({ PeoplePicker: () => null }));
vi.mock("@/components/shared/PersonPreview", () => ({ PersonPreview: () => null }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const staff: StaffRow = { id:"staff-1",personId:"synthetic-person",name:"Synthetic Staff",imageUrl:null,
  role:"CARE",revision:3,readDocuments:false,recordAttendance:true };
const staffProps={teamId:"team-1",seasonId:"season-1",season:"Synthetic Season",rows:[staff],canManage:true};
const member: SquadMember={id:"roster-1",version:"first",status:"ACTIVE",shirtNumber:12,positionLabel:"",isCaptain:false,
  isViceCaptain:false,isWebsiteVisible:false,sortOrder:0,remarks:"Internal note",showInMatchPlan:false,
  person:{id:"synthetic-player",firstName:"Synthetic",lastName:"Player",displayName:null,email:null,phone:null}};
const rosterProps={member,name:"Synthetic Player",season:"Synthetic Season",url:"/api/roster/test",onClose:vi.fn(),onSaved:vi.fn(),
  targets:[{id:"target-a",label:"Synthetic A",sameSeason:true},{id:"target-b",label:"Synthetic B",sameSeason:true},
    {id:"future-a",label:"Synthetic Future",sameSeason:false}]};
const shareName="Im Spielaufgebot für Teamverwaltung und Trainer dieses Teams anzeigen";
const checked=(element:HTMLElement)=>element.getAttribute("aria-checked");
const disabled=(element:HTMLElement)=>(element as HTMLButtonElement).disabled;

it("only submits changes to scoped staff rights after explicit Save",async()=>{
  const fetcher=vi.fn(async()=>({ok:true,json:async()=>({ok:true})}));vi.stubGlobal("fetch",fetcher);
  render(<TeamStaffPanel {...staffProps}/>);
  fireEvent.click(screen.getByRole("button",{name:"Synthetic Staff · Betreuung bearbeiten"}));
  const documents=screen.getByRole("switch",{name:"Teamdokumente lesen"});
  const attendance=screen.getByRole("switch",{name:"Anwesenheit erfassen"});
  expect(checked(documents)).toBe("false");expect(checked(attendance)).toBe("true");
  expect(documents.getAttribute("data-sce-switch-target")).toBe("comfortable");
  expect(attendance.getAttribute("data-sce-switch-target")).toBe("comfortable");
  expect(screen.queryByRole("checkbox")).toBeNull();
  fireEvent.click(documents);fireEvent.click(attendance);
  expect(checked(documents)).toBe("true");expect(checked(attendance)).toBe("false");
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
  expect(fetcher).toHaveBeenCalledWith("/api/teams/team-1/team-seasons/season-1/staff",expect.objectContaining({
    method:"POST",body:JSON.stringify({action:"update",id:staff.id,revision:3,role:"CARE",readDocuments:true,recordAttendance:false})
  }));
  await waitFor(()=>expect(screen.queryByRole("switch",{name:"Teamdokumente lesen"})).toBeNull());
});

it("does not expose editable rights without management authority, and cancelling leaves no command",()=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const view=render(<TeamStaffPanel {...staffProps} canManage={false}/>);
  expect(screen.queryByRole("button",{name:/bearbeiten|Rolle zuweisen/})).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
  view.rerender(<TeamStaffPanel {...staffProps}/>);
  fireEvent.click(screen.getByRole("button",{name:"Synthetic Staff · Betreuung bearbeiten"}));
  fireEvent.click(screen.getByRole("switch",{name:"Teamdokumente lesen"}));
  fireEvent.click(screen.getByRole("button",{name:"Abbrechen"}));
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Synthetic Staff · Betreuung bearbeiten"}));
  expect(checked(screen.getByRole("switch",{name:"Teamdokumente lesen"}))).toBe("false");
});

it("does not share an existing note until explicitly toggled and saved",async()=>{
  const fetcher=vi.fn(async()=>({ok:true,json:async()=>({status:200})}));vi.stubGlobal("fetch",fetcher);
  render(<SquadEditor {...rosterProps}/>);
  const share=screen.getByRole("switch",{name:shareName});
  expect(checked(share)).toBe("false");expect(screen.queryByRole("checkbox")).toBeNull();
  expect(share.getAttribute("data-sce-switch-target")).toBe("comfortable");
  fireEvent.click(share);expect(checked(share)).toBe("true");expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
  expect(fetcher).toHaveBeenCalledWith(rosterProps.url,expect.objectContaining({
    method:"PATCH",body:JSON.stringify({action:"edit",version:"first",shirtNumber:12,status:"ACTIVE",positionLabel:"",remarks:"Internal note",showInMatchPlan:true})
  }));
});

it("requires fresh explicit confirmation after the target, shirt number, note or share choice changes",async()=>{
  const fetcher=vi.fn(async()=>({ok:true,json:async()=>({status:200})}));vi.stubGlobal("fetch",fetcher);
  render(<SquadEditor {...rosterProps}/>);
  fireEvent.change(screen.getByRole("combobox",{name:"Aktion",exact:true}),{target:{value:"transfer"}});
  const target=screen.getByRole("combobox",{name:"Zielkader",exact:true});
  fireEvent.change(target,{target:{value:"target-a"}});
  const save=screen.getByRole("button",{name:"Wechseln"});
  let confirm=screen.getByRole("switch",{name:"Teamwechsel bestätigen · Synthetic A"});
  expect(checked(confirm)).toBe("false");expect(disabled(save)).toBe(true);
  fireEvent.click(confirm);expect(disabled(save)).toBe(false);
  fireEvent.change(screen.getByLabelText("Rückennummer (optional)"),{target:{value:"13"}});
  expect(checked(confirm)).toBe("false");expect(disabled(save)).toBe(true);
  fireEvent.click(confirm);
  fireEvent.change(screen.getByLabelText("Bemerkung für das neue Team (optional)"),{target:{value:"New internal note"}});
  expect(checked(confirm)).toBe("false");
  const share=screen.getByRole("switch",{name:shareName});expect(checked(share)).toBe("false");
  fireEvent.click(confirm);fireEvent.click(share);expect(checked(confirm)).toBe("false");
  fireEvent.click(confirm);fireEvent.change(target,{target:{value:"target-b"}});
  confirm=screen.getByRole("switch",{name:"Teamwechsel bestätigen · Synthetic B"});
  expect(checked(confirm)).toBe("false");expect(screen.queryByRole("switch",{name:shareName})).toBeNull();
  expect(disabled(save)).toBe(true);expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(confirm);fireEvent.click(save);
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));
  expect(fetcher).toHaveBeenCalledWith(rosterProps.url,expect.objectContaining({
    body:JSON.stringify({action:"transfer",version:"first",shirtNumber:13,targetId:"target-b",remarks:"",showInMatchPlan:false})
  }));
});
