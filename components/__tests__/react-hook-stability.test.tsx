// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import { SceTournamentParticipantTile } from "@/components/sce/tournament/SceTournamentParticipantTile";
import { PersonalProgrammeAgendaRow } from "@/components/ui/dashboard/PersonalProgrammeAgendaRow";
import MeetingContextualTaskInlineCreateCard from "@/components/admin/aufgaben/contextual/MeetingContextualTaskInlineCreateCard";
import SprintBulkTaskPlanningPanel from "@/components/admin/club-development/SprintBulkTaskPlanningPanel";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import type { SprintPlanningTaskDto } from "@/lib/club-development/sprints/sprint-planning-types";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";

vi.mock("@/components/sporting-activity/ClubCrest", () => ({ClubCrest:()=>null}));
vi.mock("@/components/ui/dashboard/PersonalProgrammeCanonicalAgendaRow", () => ({PersonalProgrammeCanonicalAgendaRow:()=> <div>Canonical programme</div>}));
vi.mock("@/components/sporting-activity/detail/SportingActivityDetailLink", () => ({SportingActivityDetailLink:({children}:{children:React.ReactNode})=><>{children}</>}));
vi.mock("@/components/sporting-activity/SportingActivityMetaRail", () => ({SportingActivityMetaRail:()=>null}));
vi.mock("@/components/sporting-activity/SportingActivityIdentity", () => ({SportingActivityIdentity:()=>null}));
vi.mock("@/lib/personal-agenda/resolve-personal-programme-presentation", () => ({resolvePersonalProgrammeActivityPresentation:()=>null}));
vi.mock("next-intl", async () => {
  const {useState}=await import("react");
  return {useTranslations:()=>{useState(0);return (key:string)=>key;}};
});
vi.mock("@/components/admin/aufgaben/contextual/ContextualTaskInlineCreateCard",()=>({default:()=> <div>Legacy task form</div>}));
vi.mock("@/components/admin/aufgaben/contextual/ContextualTaskCreateFormBody",()=>({default:({title}:{title:string})=> <div>{title}</div>}));
vi.mock("@/components/admin/meetings/workspace/useMeetingTraktandumTaskCreateForm", async()=>{
  const {useState,useRef}=await import("react");
  return {useMeetingTraktandumTaskCreateForm:({initialTitle}:{initialTitle:string})=>{
    const [title,setTitle]=useState(initialTitle);const formRef=useRef<HTMLFormElement>(null);
    return {title,setTitle,formRef,error:null,pending:false,assigneeUserIds:[],setAssigneeUserIds:()=>{},onSubmit:()=>{},clearDraft:()=>setTitle(""),fieldsKey:0};
  }};
});
vi.mock("@/components/admin/club-development/SprintTaskTitleLink",()=>({default:({title}:{title:string})=><span>{title}</span>}));
vi.mock("@/components/admin/club-development/SprintTaskAssigneeDisplay",()=>({default:()=>null}));
const client=vi.hoisted(()=>({fetch:vi.fn()}));
vi.mock("@/lib/club-development/client-fetch",()=>({clubDevelopmentFetchJson:client.fetch}));

afterEach(()=>{cleanup();vi.clearAllMocks();});

describe("source-level conditional hook stability",()=>{
  it("switches participant and add modes without stale confirmation or hook-order failure",()=>{
    const remove=vi.fn(),add=vi.fn();
    const model={localId:"team-1",kind:"MANUAL" as const,accessibleLabel:"Synthetic team",clubLine:"Synthetic team",designationLine:null,kindBadge:null,identity:buildClubIdentity({displayName:"Synthetic team"})};
    const {rerender}=render(<SceTournamentParticipantTile variant="participant" density="dense" model={model} onRemove={remove}/>);
    fireEvent.click(screen.getByRole("button",{name:"Synthetic team entfernen"}));
    expect(screen.getByRole("button",{name:"Synthetic team endgültig entfernen"})).toBeTruthy();
    const triggerRef=createRef<HTMLButtonElement>();
    rerender(<SceTournamentParticipantTile triggerRef={triggerRef} variant="add" density="dense" onActivate={add}/>);
    expect(triggerRef.current).toBe(screen.getByRole("button",{name:"Teilnehmer hinzufügen"}));
    fireEvent.click(screen.getByRole("button",{name:"Teilnehmer hinzufügen"}));
    expect(add).toHaveBeenCalledOnce();
    rerender(<SceTournamentParticipantTile variant="participant" density="dense" model={model} onRemove={remove}/>);
    fireEvent.click(screen.getByRole("button",{name:"Synthetic team entfernen"}));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Synthetic team endgültig entfernen"}));
    expect(remove).toHaveBeenCalledExactlyOnceWith("team-1");
  });
  it("changes a programme row between canonical and fallback presentation safely",()=>{
    const item:PersonalProgrammeItem={id:"qa",sourceType:"EVENT",startsAt:new Date("2026-12-31T12:00Z"),title:"Legacy programme",typeLabel:"Event",ariaLabel:"Legacy programme",deepLink:""};
    const canonical={...item,canonicalPresentation:{} as NonNullable<PersonalProgrammeItem["canonicalPresentation"]>};
    const {rerender}=render(<PersonalProgrammeAgendaRow item={item} timeLabel="12:00"/>);
    expect(screen.getByText("Legacy programme")).toBeTruthy();
    rerender(<PersonalProgrammeAgendaRow item={canonical} timeLabel="12:00"/>);
    expect(screen.getByText("Canonical programme")).toBeTruthy();
    rerender(<PersonalProgrammeAgendaRow item={{...item,status:"cancelled"}} timeLabel="12:00"/>);
    expect(screen.getByText("statusCancelled")).toBeTruthy();
  });
  it("switches a meeting task card between legacy and Traktandum without retaining stale draft state",()=>{
    const change=vi.fn();
    const legacy={expanded:false,onExpandedChange:change,initialTitle:"Legacy"} as ComponentProps<typeof MeetingContextualTaskInlineCreateCard>;
    const traktandum={expanded:false,onExpandedChange:change,initialTitle:"New agenda task",meetingId:"meeting-1",agendaItemId:"agenda-1",contextType:"MEETING",contextId:"meeting-1",orgUnitOptions:[],timeZone:"Europe/Zurich"} as ComponentProps<typeof MeetingContextualTaskInlineCreateCard>;
    const {rerender}=render(<MeetingContextualTaskInlineCreateCard {...legacy}/>);
    expect(screen.getByText("Legacy task form")).toBeTruthy();
    rerender(<MeetingContextualTaskInlineCreateCard {...traktandum}/>);
    expect(screen.getByText("New agenda task")).toBeTruthy();
    rerender(<MeetingContextualTaskInlineCreateCard {...legacy}/>);
    expect(screen.getByText("Legacy task form")).toBeTruthy();
    rerender(<MeetingContextualTaskInlineCreateCard {...{...traktandum,initialTitle:"Different agenda task"}}/>);
    expect(screen.getByText("Different agenda task")).toBeTruthy();
  });
  it("filters a standalone sprint group to zero and restores its selection safely",async()=>{
    const task=(id:string,title:string):SprintPlanningTaskDto=>({id,title,status:"OPEN",statusLabel:"Offen",publicReference:null,assignees:[],assigneeLabels:[],dueAt:null,selectable:true,inTargetSprint:false,otherSprintTitle:null,exclusionReason:null,targetId:null,targetTitle:null,strategyId:null,strategyTitle:null,orgUnitLabel:null,taskHref:"/dashboard/tasks/"+id});
    client.fetch.mockResolvedValue({ok:true,data:{catalog:{initiativeGroups:[],standaloneGroup:{tasks:[task("a","Alpha"),task("b","Beta")]}}}});
    render(<SprintBulkTaskPlanningPanel sprintId="synthetic-phase" onAdded={vi.fn()}/>);
    fireEvent.click(screen.getByTestId("sprint-bulk-planning-toggle"));
    const selectionSwitch=await screen.findByTestId("sprint-planning-task-a");
    fireEvent.click(selectionSwitch);
    const group=screen.getByRole("switch",{name:"Alle auswählbaren Aufgaben ohne übergeordnete Aufgabe auswählen"});
    expect(group).toHaveAttribute("aria-checked","false");
    expect(screen.getByTestId("sprint-planning-standalone")).toHaveTextContent("1 von 2 ausgewählt");
    expect(selectionSwitch).toHaveAttribute("aria-checked","true");
    const search=screen.getByTestId("sprint-bulk-planning-search");
    fireEvent.change(search,{target:{value:"no matching task"}});
    await waitFor(()=>expect(screen.queryByTestId("sprint-planning-standalone")).toBeNull());
    fireEvent.change(search,{target:{value:""}});
    await waitFor(()=>expect(screen.getByTestId("sprint-planning-standalone")).toHaveTextContent("1 von 2 ausgewählt"));
    expect(screen.getByRole("switch",{name:"Alle auswählbaren Aufgaben ohne übergeordnete Aufgabe auswählen"})).toHaveAttribute("aria-checked","false");
    expect(screen.getByTestId("sprint-planning-task-a")).toHaveAttribute("aria-checked","true");
  });
});
