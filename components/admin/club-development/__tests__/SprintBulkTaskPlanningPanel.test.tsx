// @vitest-environment jsdom
import { render,screen,within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect,it,vi } from "vitest";
import type { ReactNode } from "react";
import SprintBulkTaskPlanningPanel from "../SprintBulkTaskPlanningPanel";
import type {SprintPlanningTaskDto} from "@/lib/club-development/sprints/sprint-planning-types";
const fetchCatalog=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/club-development/client-fetch",()=>({clubDevelopmentFetchJson:fetchCatalog}));
vi.mock("../SprintTaskTitleLink",()=>({default:({title}:{title:string})=><span>{title}</span>}));
vi.mock("../SprintTaskAssigneeDisplay",()=>({default:()=>null}));
vi.mock("@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell",()=>({
  default:({children,actionLabel,expanded,onExpandedChange}:{children:ReactNode;actionLabel:string;expanded:boolean;onExpandedChange:(next:boolean)=>void})=>
    <><button onClick={()=>onExpandedChange(!expanded)}>{actionLabel}</button>{expanded?children:null}</>,
}));
const row=(id:string,title:string,selectable=true):SprintPlanningTaskDto=>({id,title,selectable,publicReference:null,status:"OPEN",statusLabel:"Offen",assignees:[],assigneeLabels:[],dueAt:null,inTargetSprint:false,otherSprintTitle:null,exclusionReason:selectable?null:"Nicht verfügbar",targetId:null,targetTitle:null,strategyId:null,strategyTitle:null,orgUnitLabel:null,taskHref:"/dashboard/aufgaben/"+id});
it("keeps partial and bulk sprint selection keyboard accessible without checkbox controls",async()=>{
  const user=userEvent.setup();
  fetchCatalog.mockResolvedValue({ok:true,data:{catalog:{initiativeGroups:[],standaloneGroup:{tasks:[row("a","Planung"),row("b","Termin"),row("c","Gesperrt",false)]}}}});
  render(<SprintBulkTaskPlanningPanel sprintId="current" onAdded={vi.fn()}/>);
  await user.click(screen.getByRole("button",{name:"Bestehende Aufgabe hinzufügen"}));
  const group=await screen.findByTestId("sprint-planning-standalone");
  const all=within(group).getByRole("switch",{name:/Alle auswählbaren Aufgaben/});
  const one=within(group).getByRole("switch",{name:/Aufgabe Planung/});
  const blocked=within(group).getByRole("switch",{name:/Aufgabe Gesperrt/});
  expect(blocked).toBeDisabled();
  expect(all).toHaveAttribute("aria-checked","false");
  one.focus();await user.keyboard(" ");
  expect(one).toHaveAttribute("aria-checked","true");
  expect(all).toHaveAttribute("aria-checked","false");
  expect(group).toHaveTextContent("1 von 2 ausgewählt");
  await user.click(all);
  expect(all).toHaveAttribute("aria-checked","true");
  expect(group).toHaveTextContent("2 von 2 ausgewählt");
  await user.click(all);
  expect(group).toHaveTextContent("0 von 2 ausgewählt");
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(fetchCatalog.mock.calls.every(call=>!call[1]||call[1].method!=="POST")).toBe(true);
});
