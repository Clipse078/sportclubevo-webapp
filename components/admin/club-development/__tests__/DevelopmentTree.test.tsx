// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { StrategyTargetOverview } from "@/lib/club-development/strategy-overview";
import DevelopmentTree, { TaskList } from "../DevelopmentTree";

const { refresh, request } = vi.hoisted(() => ({ refresh: vi.fn(), request: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/vereinsleitung/club-entwicklung",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => ({ updateAufgabeTitleAction: vi.fn() }));

function goal(id: string, title: string, status: string): StrategyTargetOverview {
  return {
    id, title, status, createdAt: "2026-12-01T00:00:00Z", publicReference: null,
    responsibleLabel: null, orgUnitLabel: null, outcomeProgressPercent: null,
    linkedInitiativeCount: 0, deliveryProgressPercent: null, deliveryProgressCaption: "", deliveryProgressCount: {completed:0,total:3},
    linkedClubStrategyId: "synthetic-strategy", linkedClubStrategyTitle: "Synthetic strategy",
    outcomeProgressUnknownReason: null, deliveryProgressUnknownReason: null, metrics: [],
  };
}
const groups = [{
  id: "synthetic-strategy", state: "Aktiv", title: "Synthetic strategy", owner: null,
  progress: "1/2 Ziele",
  goals: [goal("goal-a", "Synthetic goal A", "ACTIVE"), goal("goal-b", "Synthetic goal B", "COMPLETED")],
}];
function tree(manage: boolean, readTasks = false) {
  return <DevelopmentTree groups={groups} independent={[]} detail manage={manage} canAssign={manage}
    readTasks={readTasks} editTasks={false} options={[]} zone="Europe/Zurich"
    storageKey="synthetic-tenant:synthetic-user" />;
}

beforeEach(() => {
  request.mockReset(); refresh.mockReset(); sessionStorage.clear(); localStorage.clear();
  vi.stubGlobal("fetch", request);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Consolidated strategy detail hierarchy", () => {
  it("renders each linked goal once with its own status, no duplicate strategy or write controls for a reader", () => {
    render(tree(false));
    expect(screen.getAllByText("Synthetic goal A")).toHaveLength(1);
    expect(screen.getByRole("link",{name:"Synthetic goal A"}).closest("[data-level]")?.querySelector("[data-hierarchy-kind=goal]")).toHaveTextContent("Ziel");
    expect(screen.queryByRole("button",{name:"Synthetic goal A · Titel bearbeiten"})).not.toBeInTheDocument();
    expect(screen.getAllByText("Synthetic goal B")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Synthetic goal A" }).getAttribute("href")).toContain("/vereinsleitung/targets/goal-a");
    expect(screen.getByText("Aktiv")).toBeInTheDocument();
    expect(screen.getByText("Abgeschlossen")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Synthetic strategy" })).toBeNull();
    expect(screen.getByText("Synthetic strategy").closest("details")).toContainElement(screen.getByText("Synthetic goal B"));
    expect(screen.getByText("Synthetic goal A").closest("details")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ziel hinzufügen|Reihenfolge ändern|löschen/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it("creates a new goal inline, scoped to its strategy, and refreshes only after the synthetic response", async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({ target: { id: "synthetic-created" } }) });
    render(tree(true));
    fireEvent.click(screen.getByRole("button", { name: "Ziel hinzufügen" }));
    const input = screen.getByRole("textbox", { name: "Ziel · Titel" });
    expect(input.closest('[data-sce-contextual-create-flow="inline-collapsible"]')).not.toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "  Synthetic new goal  " } });
    fireEvent.click(screen.getByRole("button", { name: "Erstellen" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("/api/targets", expect.objectContaining({
      method: "POST", body: JSON.stringify({ title: "Synthetic new goal", strategyId: "synthetic-strategy" }),
    }));
  });
});

describe("Compact rows and direct status", () => {
  it("exposes authoritatively supplied task counts only for task readers", () => {
    const view = render(tree(false, true));
    expect(screen.getAllByText("0/3 Aufgaben")).toHaveLength(1);
    expect(screen.getByText("Synthetic goal B").closest("details")).not.toHaveTextContent("0/3 Aufgaben");
    view.rerender(tree(false));
    expect(screen.queryByText("0/3 Aufgaben")).not.toBeInTheDocument();
  });

  it("updates a goal through a focused, conflict-aware PATCH", async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({target:{status:"PAUSED"}}) });
    render(tree(true));
    const control = screen.getByRole("combobox", {name:"Status · Synthetic goal A"});
    fireEvent.change(control, {target:{value:"PAUSED"}});
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(request).toHaveBeenCalledWith("/api/targets/goal-a", expect.objectContaining({
      method:"PATCH", body:JSON.stringify({field:"status",before:"ACTIVE",value:"PAUSED"})
    }));
    expect(control).toHaveValue("PAUSED");
  });

  it("keeps the last authorised server list without a redundant mount fetch and has real task navigation", () => {
    render(<TaskList id="goal-a" edit initial={[{id:"task-a",title:"Sample task",status:"OPEN",statusLabel:"Offen",responsibleLabel:null,href:"/dashboard/aufgaben/task-a"}]}
      create returnTo="/vereinsleitung/targets/goal-a"/>);
    expect(screen.getByRole("link",{name:"Sample task"})).toHaveAttribute("href","/dashboard/aufgaben/task-a?returnTo=%2Fvereinsleitung%2Ftargets%2Fgoal-a");
    expect(screen.getByRole("button",{name:"Aufgabe hinzufügen"})).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps quick create available if an expanded goal task fetch fails", async () => {
    request.mockResolvedValue(Response.json({error:"Unavailable"},{status:503}));
    render(<TaskList id="goal-a" edit create/>);
    await waitFor(()=>expect(screen.getByRole("alert")).toHaveTextContent("Aufgaben konnten nicht geladen werden"));
    expect(screen.getByRole("button",{name:"Aufgabe hinzufügen"})).toBeVisible();
  });
});

describe("Resolved responsibility preview", () => {
  it("renders a separate preview button for active goal owners without taking over assignment", async () => {
    const owned = { ...groups[0], goals: [
      { ...groups[0].goals[0], ownerId: "active-person", responsibleLabel: "Fixture Owner" },
      { ...groups[0].goals[1], responsibleLabel: "Historical label" },
    ] };
    render(<DevelopmentTree groups={[owned]} independent={[]} detail manage canAssign
      readTasks={false} editTasks={false} options={[]} zone="Europe/Zurich" storageKey="synthetic-preview" />);
    const assignment = screen.getByRole("button", { name: /Synthetic goal A · Verantwortlich: Fixture Owner ändern/ });
    const preview = screen.getByRole("button", { name: "Personenkarte für Fixture Owner" });
    expect(assignment.contains(preview)).toBe(false);
    expect(preview.contains(assignment)).toBe(false);
    expect(screen.queryByRole("button", { name: "Personenkarte für Historical label" })).toBeNull();
    fireEvent.click(preview);
    expect((await screen.findByRole("dialog", { name: "Fixture Owner" })).textContent).toContain("Verantwortlich");
    expect(request).not.toHaveBeenCalled();
  });
  it("shows resolved task cards inside backlog and leaves unresolved account labels alone", async () => {
    render(<TaskList id="goal-a" inBacklog edit={false} initial={[
      { id:"task-a", title:"Resolved task", status:"OPEN",statusLabel:"Offen",responsibleLabel:"Fixture Person",
        people:[{name:"Fixture Person",imageUrl:null,resolvedPerson:true}],href:"/dashboard/aufgaben/task-a" },
      { id:"task-b", title:"Legacy task", status:"OPEN",statusLabel:"Offen",responsibleLabel:"Legacy label",
        people:[{name:"Legacy label",imageUrl:null,resolvedPerson:false}],href:"/dashboard/aufgaben/task-b" },
    ]}/>);
    fireEvent.click(screen.getByRole("button", { name: "Personenkarte für Fixture Person" }));
    expect(await screen.findByRole("dialog", { name:"Fixture Person" })).toBeTruthy();
    expect(screen.queryByRole("button", { name:"Personenkarte für Legacy label" })).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });
});


describe("CR010 direct parked task status and confirmation parity", () => {
  const parked = { id:"parked-task", title:"Synthetic parked task", status:"OPEN" as const, statusLabel:"Offen", responsibleLabel:null, href:"/dashboard/aufgaben/parked-task" };
  function parkedTree(editable: boolean) {
    const withTask = { ...groups[0], goals: [{ ...groups[0].goals[0], indexedTaskIds: [parked.id] }, groups[0].goals[1]] };
    return <DevelopmentTree groups={[withTask]} independent={[]} detail={false} manage={editable} canAssign={editable}
      readTasks editTasks={editable} backlog={{ strategies:[], goals:[], tasks:[parked] }} options={[]}
      zone="Europe/Zurich" storageKey="synthetic-parked"/>;
  }
  function openBacklog() {
    fireEvent.click(screen.getByRole("button", { name: /Backlog.*1 Aufgabe/ }));
  }

  it("changes an individually parked task using the existing guarded status endpoint", async () => {
    request.mockResolvedValue(Response.json({ task: { id: parked.id, status: "IN_PROGRESS" } }));
    render(parkedTree(true));
    openBacklog();
    const select=screen.getByRole("combobox",{name:"Status · Synthetic parked task"});
    fireEvent.change(select,{target:{value:"IN_PROGRESS"}});
    await waitFor(()=>expect(refresh).toHaveBeenCalledTimes(1));
    expect(select).toHaveValue("IN_PROGRESS");
    expect(request).toHaveBeenCalledExactlyOnceWith("/api/club-development/tasks/parked-task/status",expect.objectContaining({
      method:"PATCH",body:JSON.stringify({status:"IN_PROGRESS",currentStatus:"OPEN"})
    }));
  });

  it.each([
    { name:"conflict", response:()=>Response.json({error:"Status veraltet"},{status:409}), message:"Status veraltet" },
    { name:"missing task", response:()=>Response.json({}), message:"nicht bestätigt" },
    { name:"wrong record", response:()=>Response.json({task:{id:"foreign", status:"IN_PROGRESS"}}), message:"nicht bestätigt" },
    { name:"wrong status", response:()=>Response.json({task:{id:parked.id, status:"OPEN"}}), message:"nicht bestätigt" },
    { name:"redirected success", response:()=>Object.defineProperty(Response.json({task:{id:parked.id, status:"IN_PROGRESS"}}),"redirected",{value:true}), message:"nicht bestätigt" },
  ])("rolls back $name without claiming persistence or refreshing", async ({response,message})=>{
    request.mockResolvedValue(response());
    render(parkedTree(true));
    openBacklog();
    const select=screen.getByRole("combobox",{name:"Status · Synthetic parked task"});
    fireEvent.change(select,{target:{value:"IN_PROGRESS"}});
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(select).toHaveValue("OPEN");
    expect(refresh).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("shows the same status read-only without task management and assignment capability", ()=>{
    render(parkedTree(false));openBacklog();
    expect(screen.getByText("Synthetic parked task")).toBeInTheDocument();
    expect(screen.queryByRole("combobox",{name:"Status · Synthetic parked task"})).not.toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });
});


describe("Scope-safe task reads and overdue filter", () => {
  const task = (id:string,title:string) => ({id,title,status:"OPEN" as const,statusLabel:"Offen",responsibleLabel:null,href:"/dashboard/aufgaben/"+id});

  it("replaces an authoritative server snapshot and ignores an earlier goal's read", async () => {
    let resolveOld!: (response:Response)=>void;
    request.mockReturnValueOnce(new Promise<Response>(resolve=>{resolveOld=resolve;}));
    const view=render(<TaskList id="old-goal" edit={false}/>);
    expect(request).toHaveBeenCalledTimes(1);
    const signal=request.mock.calls[0][1].signal as AbortSignal;
    const current=[task("new-task","New goal task")];
    view.rerender(<TaskList id="new-goal" edit={false} initial={current}/>);
    expect(signal.aborted).toBe(true);
    expect(screen.getByText("New goal task")).toBeInTheDocument();
    await act(async()=>resolveOld(Response.json({tasks:[task("old-task","Old goal task")]})));
    expect(screen.queryByText("Old goal task")).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
    // A refreshed server snapshot replaces local derived rows without a network
    // request or lingering error from the previous response.
    view.rerender(<TaskList id="new-goal" edit={false} initial={[task("replacement","Refreshed task")]}/>);
    expect(screen.getByText("Refreshed task")).toBeInTheDocument();
    expect(screen.queryByText("New goal task")).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("clears an old failed read when new authorised server data arrives", async () => {
    request.mockResolvedValueOnce(Response.json({error:"Denied"},{status:403}));
    const view=render(<TaskList id="goal-a" edit={false}/>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Aufgaben konnten nicht geladen werden");
    view.rerender(<TaskList id="goal-a" edit={false} initial={[task("authorised","Authorised task")]}/>);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Authorised task")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("removes stale private rows on a denied post-mutation read", async () => {
    const entry=task("old","Once authorised task");
    request.mockResolvedValueOnce(Response.json({tasks:[entry]}))
      .mockResolvedValueOnce(Response.json({task:{id:"old",status:"IN_PROGRESS"}}))
      .mockResolvedValueOnce(Response.json({error:"Denied"},{status:403}));
    render(<TaskList id="goal-a" edit create/>);
    const select=await screen.findByRole("combobox",{name:"Status · Once authorised task"});
    fireEvent.change(select,{target:{value:"IN_PROGRESS"}});
    expect(await screen.findByRole("alert")).toHaveTextContent("Aufgaben konnten nicht geladen werden");
    expect(screen.queryByText("Once authorised task")).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Aufgabe hinzufügen"})).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(3);
    request.mockResolvedValueOnce(Response.json({error:"Unavailable"},{status:503}));
    fireEvent.click(screen.getByRole("button",{name:"Erneut laden"}));
    await waitFor(()=>expect(request).toHaveBeenCalledTimes(4));
    expect(screen.queryByRole("button",{name:"Aufgabe hinzufügen"})).not.toBeInTheDocument();
  });

  it("uses a stable live clock for overdue goals, refreshed on focus without extra requests", () => {
    vi.useFakeTimers({toFake:["Date"]});
    try{
      vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
      const late={...goal("late","Late goal","ACTIVE"),endsAt:"2026-12-29T11:59:00Z"};
      const soon={...goal("soon","Soon goal","ACTIVE"),endsAt:"2026-12-29T12:01:00Z"};
      const done={...goal("done","Done goal","COMPLETED"),endsAt:"2026-12-28T12:00:00Z"};
      render(<DevelopmentTree groups={[]} independent={[late,soon,done]} detail={false} manage={false}
        readTasks={false} editTasks={false} options={[]} zone="Europe/Zurich" storageKey="overdue-fixture"/>);
      fireEvent.change(screen.getByRole("combobox",{name:"Filter"}),{target:{value:"late"}});
      expect(screen.getByText("Late goal")).toBeInTheDocument();
      expect(screen.queryByText("Soon goal")).not.toBeInTheDocument();
      expect(screen.queryByText("Done goal")).not.toBeInTheDocument();
      vi.setSystemTime(new Date("2026-12-29T12:02:00Z"));
      fireEvent(window,new Event("focus"));
      expect(screen.getByText("Soon goal")).toBeInTheDocument();
      expect(request).not.toHaveBeenCalled();
    }finally{vi.useRealTimers();}
  });
});
