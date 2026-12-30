// @vitest-environment jsdom
import {afterEach, expect, it, vi} from "vitest";
import {cleanup, fireEvent, render, waitFor} from "@testing-library/react";
import type {StrategyTargetOverview} from "@/lib/club-development/strategy-overview";
import GoalBoard from "../GoalBoard";

const refresh=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
vi.mock("../GoalTracking",()=>({GoalHistory:()=>null,GoalMetrics:()=>null}));
vi.mock("@/components/shared/PeoplePicker",()=>({PeoplePicker:()=>null}));
vi.mock("@/components/shared/PersonAvatar",()=>({PersonAvatar:()=>null}));

afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks()});
const goal={id:"g",title:"Goal",metrics:[]} as unknown as StrategyTargetOverview;
const task={id:"a",title:"Planung",status:"OPEN",href:"/task/a"};
function open(request:ReturnType<typeof vi.fn>){
 vi.stubGlobal("fetch",request);
 return render(<GoalBoard goal={goal} manage={false} manageMetrics={false} editTasks showTasks detailHref="/goal/g"/>);
}

it("keeps the board open after creation and focuses the new authorized task",async()=>{
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[]}))
  .mockResolvedValueOnce(Response.json({task:{id:task.id}}))
  .mockResolvedValueOnce(Response.json({tasks:[task]}));
 const ui=open(request);
 await ui.findByText("0 von 0 erledigt");
 fireEvent.click(ui.getByTestId("create-target-task-contextual-toggle"));
 const title=ui.getByLabelText("Titel");
 fireEvent.change(title,{target:{value:" Planung "}});
 fireEvent.submit(title.closest("form")!);
 const link=await ui.findByRole("link",{name:"Planung"});
 await waitFor(()=>expect(document.activeElement).toBe(link));
 expect(ui.getByText("0 von 1 erledigt")).toBeTruthy();
 expect(request.mock.calls.map(([,init])=>init.method??"GET")).toEqual(["GET","POST","GET"]);
 expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({title:"Planung"});
 expect(refresh).toHaveBeenCalledTimes(1);
});

it("recovers the actual status on conflict without replaying a move",async()=>{
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[task]}))
   .mockResolvedValueOnce(Response.json({error:"Aktualisiert"},{status:409}))
   .mockResolvedValueOnce(Response.json({tasks:[{...task,status:"DONE"}]}));
 const ui=open(request);
 fireEvent.change(await ui.findByRole("combobox"),{target:{value:"WAITING"}});
 await ui.findByText("1 von 1 erledigt");
 expect(ui.getByRole("alert").textContent).toBe("Aktualisiert");
 expect(request.mock.calls.map(([,init])=>init.method??"GET")).toEqual(["GET","PATCH","GET"]);
});

it("preserves the draft if the create request fails",async()=>{
 const ui=open(vi.fn().mockResolvedValueOnce(Response.json({tasks:[]}))
   .mockResolvedValueOnce(Response.json({error:"Nicht gespeichert"},{status:400})));
 await ui.findByText("0 von 0 erledigt");
 fireEvent.click(ui.getByTestId("create-target-task-contextual-toggle"));
 const title=ui.getByLabelText("Titel") as HTMLInputElement;
 fireEvent.change(title,{target:{value:"Test"}});
 fireEvent.submit(title.closest("form")!);
 expect((await ui.findByRole("alert")).textContent).toBe("Nicht gespeichert");
 expect(title.value).toBe("Test");
 expect(refresh).not.toHaveBeenCalled();
});

it("keeps the same phone card through a conflict and filters by the saved state",async()=>{
 vi.stubGlobal("ResizeObserver",class{
   constructor(private cb:(entries:unknown[])=>void){}
   observe(){this.cb([{contentRect:{width:300}}])}
   disconnect(){}
 });
 const other={...task,id:"b",title:"Budget",href:"/task/b",status:"DONE"};
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[task,other]}))
   .mockResolvedValueOnce(Response.json({error:"Aktualisiert"},{status:409}))
   .mockResolvedValueOnce(Response.json({tasks:[other,{...task,status:"WAITING"}]}));
 const ui=open(request);
 const link=await ui.findByRole("link",{name:"Planung"});
 expect(ui.queryByRole("heading",{name:/Erledigt/})).toBeNull();
 const status=ui.getByRole("combobox",{name:/Planung/}) as HTMLSelectElement;
 fireEvent.change(status,{target:{value:"IN_PROGRESS"}});
 await waitFor(()=>expect(status.value).toBe("WAITING"));
 expect(ui.getAllByRole("link")[0]).toBe(link);
 const filter=ui.getByRole("combobox",{name:"Status"});
 fireEvent.change(filter,{target:{value:"DONE"}});
 expect(ui.queryByText("Planung")).toBeNull();
 expect(ui.getByText("Budget")).toBeTruthy();
 fireEvent.change(filter,{target:{value:""}});
 expect(ui.getByText("Planung")).toBeTruthy();
 expect(request).toHaveBeenCalledTimes(3);
});

it("supports touch drop and cancels an abandoned gesture without saving",async()=>{
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[task]}))
   .mockResolvedValueOnce(Response.json({task:{...task,status:"DONE"}}));
 const ui=open(request);
 const button=await ui.findByRole("button",{name:"Status ändern für Planung"});
 const pointer=(type:string,y:number)=>fireEvent(button,Object.assign(new MouseEvent(type,{bubbles:true,clientX:40,clientY:y,button:0}),{pointerId:3,pointerType:"touch",isPrimary:true}));
 Object.defineProperty(button,"setPointerCapture",{value:vi.fn()});
 const begin=()=>{pointer("pointerdown",50);pointer("pointermove",90)};
 begin();
 expect(document.querySelector('[data-task-destination="OPEN"]')).toBeNull();
 expect(document.querySelector('[data-task-destination="DONE"]')).toBeTruthy();
 fireEvent.keyDown(window,{key:"Escape"});
 pointer("pointerup",500);
 expect(document.querySelector('[data-task-destination]')).toBeNull();
 expect(request).toHaveBeenCalledTimes(1);
 begin();
 const old=Object.getOwnPropertyDescriptor(document,"elementFromPoint");
 try{
   Object.defineProperty(document,"elementFromPoint",{configurable:true,value:()=>document.querySelector('[data-task-destination="DONE"]')});
   pointer("pointermove",500);
   pointer("pointerup",500);
   await ui.findByText("1 von 1 erledigt");
   expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({status:"DONE",currentStatus:"OPEN"});
 }finally{
   if(old)Object.defineProperty(document,"elementFromPoint",old);
   else Reflect.deleteProperty(document,"elementFromPoint");
 }
});

it("bounds the first render without limiting goal task prioritisation",async()=>{
 const tasks=Array.from({length:1000},(_,i)=>({...task,id:"t"+i,title:"Aufgabe "+i}));
 const ui=open(vi.fn().mockResolvedValueOnce(Response.json({tasks})));
 await ui.findByText("Aufgabe 0");
 expect(ui.container.querySelectorAll("article")).toHaveLength(20);
 expect(ui.getByRole("button",{name:"Aufgaben priorisieren"})).toBeTruthy();
 fireEvent.click(ui.getByText("Weitere Aufgaben anzeigen · 20 von 1000"));
 expect(ui.container.querySelectorAll("article")).toHaveLength(70);
});

it("keeps completed goal tasks locked and routes reopening to the audited task detail",async()=>{
 const request=vi.fn().mockResolvedValueOnce(Response.json({tasks:[{...task,status:"DONE"}]}));
 const ui=open(request);
 const href=await ui.findByRole("link",{name:"Wieder öffnen · Planung"});
 expect(href.getAttribute("href")).toBe(task.href);
 expect(ui.queryByRole("combobox",{name:"Status · Planung"})).toBeNull();
 expect(ui.queryByRole("button",{name:"Status ändern für Planung"})).toBeNull();
 expect(ui.container.querySelector("article")?.getAttribute("draggable")).toBe("false");
 expect(request).toHaveBeenCalledTimes(1);
});
