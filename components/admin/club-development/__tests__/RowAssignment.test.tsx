// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen,waitFor,within} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {RowAssignment,AssignmentHeader} from "../RowAssignment";

const mocks=vi.hoisted(()=>({refresh:vi.fn(),load:vi.fn(),assign:vi.fn(),notice:vi.fn(),request:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:mocks.refresh})}));
vi.mock("../assignment-actions",()=>({loadRowAssignees:mocks.load}));
vi.mock("@/app/(admin)/dashboard/aufgaben/actions",()=>({assignAufgabeAction:mocks.assign}));
vi.mock("@/lib/tasks/notify-personal-task-change",()=>({notifyPersonalTaskChange:mocks.notice}));

const version="2026-12-29T11:00:00.000Z";
const fixturePerson={id:"person-a",firstName:"Synthetic",lastName:"Person",displayName:"Synthetic Person",email:null,phone:null};
const target=(id:string)=>Response.json({target:{id,updatedAt:version,status:"ACTIVE"}});
const row=(kind:"Target"|"ClubStrategy"|"Task"="Target",id="goal-a",title="Fixture goal")=>
  <RowAssignment assignment={{kind,id}} title={title} owner="Previous owner">Previous owner</RowAssignment>;
const open=()=>fireEvent.click(screen.getByRole("button",{name:/Verantwortlich:.*ändern/}));
async function selectPerson(){
  const input=await screen.findByRole("combobox");
  fireEvent.change(input,{target:{value:"Synthetic"}});
  await screen.findByRole("option",{name:/Synthetic Person/});
  fireEvent.keyDown(input,{key:"Enter"});
  expect(screen.getByRole("button",{name:"Speichern"})).toBeEnabled();
}
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubGlobal("fetch",mocks.request);
  HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  HTMLDialogElement.prototype.close=function(){this.open=false;};
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("loads the exact goal, selects through the real keyboard picker and saves the current version",async()=>{
  mocks.request.mockResolvedValueOnce(target("goal-a")).mockResolvedValueOnce(Response.json([fixturePerson]))
    .mockResolvedValueOnce(Response.json({ok:true}));
  render(row());open();
  expect(screen.getByRole("button",{name:"Speichern"})).toBeDisabled();
  await selectPerson();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(mocks.refresh).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mocks.request).toHaveBeenNthCalledWith(3,"/api/targets/goal-a",expect.objectContaining({
    method:"PATCH",redirect:"error",body:JSON.stringify({field:"summary",before:version,value:{responsiblePersonId:"person-a"}}),
  }));
});

it("closes a previous record dialog on a scope change, aborts its read and fails closed for a mismatched response",async()=>{
  let resolveOld!:(value:Response)=>void;
  mocks.request.mockReturnValueOnce(new Promise<Response>(resolve=>{resolveOld=resolve;}))
    .mockResolvedValueOnce(target("wrong-record"));
  const view=render(row());open();
  const signal=mocks.request.mock.calls[0][1].signal as AbortSignal;
  view.rerender(row("Target","goal-b","Fixture replacement"));
  expect(signal.aborted).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
  open();
  await act(async()=>resolveOld(target("goal-a")));
  expect(await screen.findByRole("alert")).toHaveTextContent("nicht verfügbar");
  expect(screen.getByRole("button",{name:"Speichern"})).toBeDisabled();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(mocks.refresh).not.toHaveBeenCalled();
});

it.each([
  {response:()=>Response.json({}),message:"nicht bestätigt"},
  {response:()=>Object.defineProperty(Response.json({ok:true}),"redirected",{value:true}),message:"fehlgeschlagen"},
  {response:()=>Response.json({error:"conflict"},{status:409}),message:"geändert"},
])("keeps the goal dialog open on an unconfirmed save ($message)",async({response,message})=>{
  mocks.request.mockResolvedValueOnce(target("goal-a")).mockResolvedValueOnce(Response.json([fixturePerson]))
    .mockResolvedValueOnce(response());
  render(row());open();await selectPerson();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  expect(mocks.refresh).not.toHaveBeenCalled();
});

it("requires exact strategy identity before confirming success",async()=>{
  mocks.request.mockResolvedValueOnce(Response.json([fixturePerson]))
    .mockResolvedValueOnce(Response.json({id:"wrong",contentRevision:1}))
    .mockResolvedValueOnce(Response.json({id:"strategy-a",contentRevision:2}));
  render(row("ClubStrategy","strategy-a","Fixture strategy"));open();await selectPerson();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("nicht bestätigt");
  expect(mocks.refresh).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(mocks.refresh).toHaveBeenCalledTimes(1));
  expect(mocks.request).toHaveBeenNthCalledWith(3,"/api/club-development/club-strategy",expect.objectContaining({
    method:"PUT",body:JSON.stringify({clubStrategyId:"strategy-a",responsiblePersonId:"person-a"}),
  }));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps task assignment denied until the current server capability read succeeds",async()=>{
  mocks.load.mockResolvedValue(null);
  render(row("Task","task-a","Fixture task"));open();
  expect(await screen.findByRole("alert")).toHaveTextContent("nicht verfügbar");
  expect(screen.getByRole("button",{name:"Speichern"})).toBeDisabled();
  expect(mocks.assign).not.toHaveBeenCalled();
});

it("uses the task's existing assignee IDs and sends the dashboard event only after a confirmed action",async()=>{
  mocks.load.mockResolvedValue([{userId:"user-a",firstName:"Synthetic",lastName:"User",displayName:"Synthetic User",email:"",imageUrl:null}]);
  mocks.assign.mockResolvedValue({ok:true});
  render(row("Task","task-a","Fixture task"));open();
  await waitFor(()=>expect(screen.getByRole("button",{name:"Speichern"})).toBeEnabled());
  expect(screen.getByText("Synthetic User")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Speichern"}));
  await waitFor(()=>expect(mocks.refresh).toHaveBeenCalledTimes(1));
  const form=mocks.assign.mock.calls[0][0] as FormData;
  expect(form.get("taskId")).toBe("task-a");
  expect(form.get("assigneeUserIds")).toBe("user-a");
  expect(mocks.notice).toHaveBeenCalledTimes(1);
});

it("the backlog header only opens its own row, never the active row",async()=>{
  mocks.request.mockResolvedValue(target("backlog-goal"));
  render(<div data-detail="false"><div><AssignmentHeader/>{row("Target","active-goal","Active row")}</div>
    <div data-backlog-owner=""><AssignmentHeader/>{row("Target","backlog-goal","Backlog row")}</div></div>);
  const backlog=document.querySelector<HTMLElement>("[data-backlog-owner]")!;
  fireEvent.click(within(backlog).getByRole("button",{name:"Verantwortlich"}));
  const dialog=await screen.findByRole("dialog");
  expect(within(dialog).getByText("Backlog row")).toBeInTheDocument();
  expect(mocks.request).toHaveBeenCalledExactlyOnceWith("/api/targets/backlog-goal",expect.objectContaining({cache:"no-store"}));
});
