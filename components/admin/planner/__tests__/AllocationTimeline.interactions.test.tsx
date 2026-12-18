// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AllocationTimeline from "../AllocationTimeline";
import type { WeekplannerItem } from "@/lib/weekplanner/types";
import type { PlanningHubFacilityGroups } from "@/lib/planning-hub/fetch-facility-groups-client";

const availability = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-facility-availability", () => ({ useFacilityAvailability: availability }));

afterEach(() => {
  cleanup();
  availability.mockReset();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementFromPoint");
});

function setup(editable = true) {
  const item = {
    id:"match:1", eventId:"1", title:"Heimspiel", type:"MATCH",
    startAt:new Date("2027-02-08T14:00Z"), endAt:new Date("2027-02-08T15:00Z"),
    dressingRoomAllocations:[],awayDressingRoomAllocations:[],conflicts:[],
    pitchAllocations:[{facilityResourceId:"p1",code:"P1",facilityId:"a",name:"Platz 1",
      occupancyBeforeMinutes:15,occupancyAfterMinutes:30}],
  } as unknown as WeekplannerItem;
  const catalog = {PITCH_HALL:[{ resources:[{id:"p2",code:"P2",name:"Platz 2",facilityId:"a"}]}]} as unknown as PlanningHubFacilityGroups;
  const select=vi.fn(), shift=vi.fn(), edit=vi.fn();
  availability.mockReturnValue({ pitchAvailability:new Map([["p2",{status:"FREE"}]]) });
  const {container}=render(<AllocationTimeline items={[item]} locale="de-CH" timezone="UTC"
    dayKey="2027-02-08" clock={new Intl.DateTimeFormat("de-CH",{timeZone:"UTC",hour:"2-digit",minute:"2-digit"})}
    catalog={catalog} editable={()=>editable} movable={()=>editable} edit={edit} select={select} shift={shift} review={vi.fn()} />);
  const button=container.querySelector("button")!;
  return {item,button,select,shift,edit};
}

it("checks the entire buffered interval only when activated and opens a draft only after choice", ()=>{
  const {item,button,edit}=setup();
  expect(availability).not.toHaveBeenCalled();
  const original=HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView=vi.fn();
  try {
    fireEvent.click(button,{detail:0});
    expect(availability.mock.calls[0][0]).toMatchObject({
      startAt:"2027-02-08T13:45:00.000Z",endAt:"2027-02-08T15:30:00.000Z",excludeEventId:"1",
    });
    expect(edit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:/Platz 2/}));
    expect(edit).toHaveBeenCalledWith(item,"pitch",expect.objectContaining({from:"P1",to:"P2",resourceId:"p2"}));
  } finally {HTMLElement.prototype.scrollIntoView=original}
});

it("retains inspection only for read-only access",()=>{
  const {button,select,edit,shift}=setup(false);
  fireEvent.click(button);
  expect(select).toHaveBeenCalledOnce();
  expect(availability).not.toHaveBeenCalled();
  expect(edit).not.toHaveBeenCalled();
  expect(shift).not.toHaveBeenCalled();
});

it("cancels an in-progress drag on Escape and accepts the next drag",()=>{
  vi.stubGlobal("PointerEvent",class extends MouseEvent {readonly isPrimary=true; readonly pointerId=4;});
  const {button,shift,item}=setup();
  Object.defineProperty(button,"setPointerCapture",{value:vi.fn()});
  Object.defineProperty(button.parentElement,"clientWidth",{value:400});
  Object.defineProperty(document,"elementFromPoint",{configurable:true,value:()=>button});
  for (const cancel of [true,false]) {
    fireEvent.pointerDown(button,{clientX:20});
    fireEvent.pointerMove(button,{clientX:120});
    if(cancel)fireEvent.keyDown(window,{key:"Escape"});
    fireEvent.pointerUp(button,{clientX:120});
    expect(shift).toHaveBeenCalledTimes(cancel?0:1);
  }
  // One quarter of the buffered 13:00–16:00 axis is 45 minutes.
  expect(shift).toHaveBeenCalledWith(item,45);
});

it("keeps vertical phone swipes for scrolling and clears grip feedback on cancellation",()=>{
  vi.stubGlobal("PointerEvent",class extends MouseEvent {readonly isPrimary=true; readonly pointerId=4;});
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const {shift,edit}=setup();
  expect(document.querySelectorAll("[data-timeline-booking]")).toHaveLength(1);
  const grip=document.querySelector<HTMLElement>("[data-grip]")!;
  const button=grip.closest("button")!;
  Object.defineProperty(button,"setPointerCapture",{value:vi.fn()});
  for(const source of [button,grip]){
    fireEvent.pointerDown(source,{clientX:20,clientY:30});
    fireEvent.pointerMove(button,{clientX:21,clientY:100});
    expect(button.hasAttribute("data-dragging")).toBe(source===grip);
    fireEvent.pointerCancel(button);
    expect(button.hasAttribute("data-dragging")).toBe(false);
    fireEvent.pointerUp(button,{clientX:21,clientY:100});
  }
  expect(availability).not.toHaveBeenCalled();
  expect(shift).not.toHaveBeenCalled();
  expect(edit).not.toHaveBeenCalled();
});
