// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { UMSETZUNGSPLANUNG_DND_MIME } from "@/lib/club-development/umsetzungsplanung-dnd";
import { UmsetzungsplanungDragProvider, useUmsetzungsplanungDrag } from "../UmsetzungsplanungDragContext";
import Zone from "../UmsetzungsplanungPhaseScheduleDropZone";

afterEach(() => { cleanup(); vi.useRealTimers(); });

function Source() {
  const drag = useUmsetzungsplanungDrag();
  return <>
    <button onClick={() => drag.beginDrag({taskId:"a",source:"unplanned"})}>Start</button>
    <button onClick={drag.endDrag}>Cancel</button>
  </>;
}

function setup(manage = true, accept = true) {
  const assign = vi.fn(async () => {});
  const expand = vi.fn();
  render(<UmsetzungsplanungDragProvider canManagePlanning={manage}>
    <Source />
    <Zone phaseId="p" phaseTitle="Sommer" acceptDrop={accept} onAssignTask={assign} onExpandPhase={expand}>
      Sommer
    </Zone>
  </UmsetzungsplanungDragProvider>);
  const zone = screen.getByTestId("umsetzungsplanung-phase-drop-p");
  const start = () => fireEvent.click(screen.getByText("Start"));
  const drop = (id: string, mime = UMSETZUNGSPLANUNG_DND_MIME) => fireEvent.drop(zone, {
    dataTransfer:{getData:(key:string) => key === mime ? JSON.stringify({source:"unplanned",taskId:id}) : ""},
  });
  return {zone,start,drop,assign,expand};
}

it("accepts only one matching local task from a managed planning drag", () => {
  const {start,drop,assign} = setup();
  drop("a");
  start();
  drop("a","text/plain");
  drop("b");
  expect(assign).not.toHaveBeenCalled();
  drop("a");
  drop("a");
  expect(assign).toHaveBeenCalledTimes(1);
  expect(assign).toHaveBeenCalledWith("a");
});

it.each([[false,true],[true,false]])("blocks a read-only source or destination (%s, %s)", (manage,accept) => {
  const {start,drop,assign} = setup(manage,accept);
  start();
  drop("a");
  expect(assign).not.toHaveBeenCalled();
});

it("cancels delayed expansion when the drag ends", () => {
  vi.useFakeTimers();
  const {zone,start,expand} = setup();
  start();
  fireEvent.dragOver(zone,{dataTransfer:{}});
  fireEvent.click(screen.getByText("Cancel"));
  vi.advanceTimersByTime(600);
  expect(expand).not.toHaveBeenCalled();
});
