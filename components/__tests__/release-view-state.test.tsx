// @vitest-environment jsdom
import {act, cleanup, fireEvent, render, renderHook} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";
import {useComposerResponsivePresentation} from "@/lib/sce/activity-composer/use-composer-responsive-presentation";
import {SceActivityDateInput} from "@/components/sce/activity-datetime/SceActivityDateInput";
import {usePlanningHubCalendarZeit} from "@/hooks/use-planning-hub-calendar-zeit";
import {parsePlanningHubUrlState} from "@/lib/planning-hub/planner-url";

afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it("reads the breakpoint immediately on resize and on return from page mode",()=>{
  vi.stubGlobal("innerWidth",768);
  const ui=renderHook(({page})=>useComposerResponsivePresentation(page?"page":"overlay"),{initialProps:{page:false}});
  expect(ui.result.current).toBe("fullscreen");
  vi.stubGlobal("innerWidth",769);
  fireEvent(window,new Event("resize"));
  expect(ui.result.current).toBe("overlay");
  ui.rerender({page:true});
  vi.stubGlobal("innerWidth",390);
  expect(ui.result.current).toBe("page");
  ui.rerender({page:false});
  expect(ui.result.current).toBe("fullscreen");
});

it("drops an invalid local draft when the parent supplies another date",()=>{
  const change=vi.fn();
  const field=(value:string)=><SceActivityDateInput label="Termin" value={value} onChange={change}/>;
  const ui=render(field("2026-12-30"));
  const input=ui.getByRole("textbox") as HTMLInputElement;
  fireEvent.change(input,{target:{value:"31.02.2027"}});
  fireEvent.blur(input);
  expect(input.getAttribute("aria-invalid")).toBe("true");
  ui.rerender(field("2027-01-15"));
  expect(input.value).toBe("15.01.2027");
  expect(input.getAttribute("aria-invalid")).toBe("false");
  expect(change).not.toHaveBeenCalled();
});

it("keeps a daypart local until the calendar scope changes and follows browser history",()=>{
  const prior=window.location.href;
  try{
    const initial={...parsePlanningHubUrlState({ansicht:"kalender"}),week:"2026-12-21",calendarZeit:"morgen" as const};
    const ui=renderHook(state=>usePlanningHubCalendarZeit(state,{timeZone:"Europe/Zurich"}),{initialProps:initial});
    act(()=>ui.result.current.setCalendarZeit("abend"));
    expect(ui.result.current.urlState.calendarZeit).toBe("abend");
    ui.rerender({...initial});
    expect(ui.result.current.urlState.calendarZeit).toBe("abend");
    ui.rerender({...initial,week:"2026-12-28"});
    expect(ui.result.current.urlState.calendarZeit).toBe("morgen");
    history.replaceState(null,"","?zeit=nachmittag");
    fireEvent(window,new PopStateEvent("popstate"));
    expect(ui.result.current.urlState.calendarZeit).toBe("nachmittag");
  }finally{history.replaceState(null,"",prior);}
});
