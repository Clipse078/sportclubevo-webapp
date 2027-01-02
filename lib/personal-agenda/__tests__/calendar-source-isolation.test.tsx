import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import PersonalKalenderWorkspace from "@/components/admin/kalender/PersonalKalenderWorkspace";
import { loadPersonalCalendarMonthBundle as load } from "../load-personal-calendar-month-bundle";
import { deferCalendarDayRows } from "../defer-calendar-day-rows";

const source = vi.hoisted(() => ({ programme:vi.fn(), tasks:vi.fn(), permissions:vi.fn() }));
vi.mock("../load-personal-programme", () => ({loadPersonalProgramme:source.programme}));
vi.mock("../task-projections", () => ({loadTaskDeadlineProjections:source.tasks}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({getRequestEffectivePermissions:source.permissions}));
vi.mock("@/components/admin/kalender/PersonalKalenderMonthWorkspace", () => ({
  default: () => <div>Calendar grid</div>,
}));

const args = {tenantId:"club",userId:"reader",monthParam:"2027-01",timeZone:"Europe/Zurich",
  now:new Date("2027-01-05T10:00:00Z"),quelle:"alle" as const,permissionKeys:[PERMISSIONS.TASKS_VIEW],allowPartial:true};
const start = new Date("2027-01-12T23:15:00Z");
const event = {id:"event:one",title:"Session",startsAt:start,endsAt:null,sourceType:"EVENT",deepLink:"/dashboard"};
const deadline = {id:"task:one",title:"Task",startAt:start,endAt:null,sourceType:"TASK",href:"/dashboard/aufgaben/one"};
const programme = {supported:true,teamIds:["a"],items:[event],hasLinkedPerson:true,
  range:{rangeStart:start,rangeEnd:start}};
function html(result: Awaited<ReturnType<typeof load>>) {
  return renderToStaticMarkup(<PersonalKalenderWorkspace itemsByDayKey={result.itemsByDayKey} timeZone={args.timeZone}
    timeLabelById={{}} urlState={{month:"2027-01",quelle:"alle"}} supported={result.supported}
    failedSources={result.failedSources} />);
}

describe("Calendar source isolation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    source.programme.mockResolvedValue(programme);
    source.tasks.mockResolvedValue([deadline]);
  });

  it("starts authorised reads together and keeps local day and canonical tie order", async () => {
    let release!: () => void;
    source.programme.mockReturnValueOnce(new Promise(resolve=>{release=()=>resolve(programme);}));
    const pending = load(args);
    expect(source.tasks).toHaveBeenCalledWith(expect.objectContaining({tenantId:"club",userId:"reader",tasksViewAuthorized:true}));
    release();
    const result = await pending;
    expect(result.itemsByDayKey["2027-01-13"].map(item=>item.id)).toEqual(["event:one","task:one"]);
    expect(result.failedSources).toBeUndefined();
    expect(html(result)).not.toContain("Erneut laden");
  });

  it("retains tasks when programme fails and keeps a month-specific retry", async () => {
    source.programme.mockRejectedValue(new Error("internal fixture data"));
    const result=await load(args);
    expect(result.items.map(item=>item.id)).toEqual(["task:one"]);
    expect(result.programmeLoad.teamIds).toEqual([]);
    const markup=html(result);
    expect(markup).toContain("Termine konnten nicht geladen werden");
    expect(markup).toContain("Calendar grid");
    expect(markup).toContain("/dashboard/kalender?monat=2027-01");
    expect(markup).not.toContain("internal fixture data");
  });

  it("retains programme when deadlines fail without fabricating a task count",async()=>{
    source.tasks.mockRejectedValue(new Error("unavailable"));
    const result=await load(args);
    expect(result.items.map(item=>item.id)).toEqual(["event:one"]);
    expect(result.failedSources).toEqual(["aufgaben"]);
    expect(html(result)).toContain("Aufgaben konnten nicht geladen werden");
    expect(html(result)).toContain("Calendar grid");
  });

  it("offers retry instead of a false empty grid or account advice on full failure",async()=>{
    source.tasks.mockRejectedValue(new Error("read error"));
    source.programme.mockRejectedValue(new Error("read error"));
    const markup=html(await load(args));
    expect(markup).toContain("Termine und Aufgaben konnten nicht geladen werden");
    expect(markup).not.toContain("Calendar grid");
    expect(markup).not.toContain("Zuordnung");
    expect(markup).toContain("Erneut laden");
  });

  it("never starts a task query without tasks.view or either source before permission resolution",async()=>{
    source.permissions.mockRejectedValue(new Error("scope changed"));
    await expect(load({...args,permissionKeys:undefined})).rejects.toThrow("scope changed");
    expect(source.programme).not.toHaveBeenCalled();
    expect(source.tasks).not.toHaveBeenCalled();
    const result=await load({...args,permissionKeys:[]});
    expect(source.tasks).not.toHaveBeenCalled();
    expect(result.failedSources).toBeUndefined();
    expect(result.items.map(item=>item.id)).toEqual(["event:one"]);
  });

  it("honours source filters and preserves strict callers and framework control signals",async()=>{
    source.tasks.mockRejectedValueOnce(new Error("strict"));
    await expect(load({...args,quelle:"aufgaben",allowPartial:false})).rejects.toThrow("strict");
    expect(source.programme).not.toHaveBeenCalled();
    const signal=Object.assign(new Error("control"),{digest:"NEXT_REDIRECT"});
    source.programme.mockRejectedValueOnce(signal);
    await expect(load({...args,quelle:"termine"})).rejects.toBe(signal);
    expect(source.tasks).toHaveBeenCalledTimes(1);
  });
});

// The desktop month renders only three rows before the explicit day agenda.
it("defers hidden calendar entry formatting while retaining every agenda row and identity", () => {
  const items = Array.from({ length: 56 }, (_, index) => ({ id: "task:" + index }));
  const visible = items.slice(0, 3).map(item => ({ id: item.id, scope: "current" }));
  const build = vi.fn((item: { id: string }) => ({ id: item.id, scope: "current" }));
  const rows = deferCalendarDayRows(items, visible, build);
  expect(rows).toHaveLength(56);
  expect(rows.slice(0, 3).map(row => row.entry)).toEqual(visible);
  expect(rows.some(row => row.item.id === "task:55")).toBe(true);
  expect(build).not.toHaveBeenCalled();
  expect(rows.map(row => row.entry.id)).toEqual(items.map(item => item.id));
  expect(build).toHaveBeenCalledTimes(53);
  expect(rows.map(row => row.entry.id)).toEqual(items.map(item => item.id));
  expect(build).toHaveBeenCalledTimes(53);
  const next = deferCalendarDayRows(items, [], item => ({ id: item.id, scope: "next" }));
  expect(next[55]?.entry.scope).toBe("next");
  expect(rows[55]?.entry.scope).toBe("current");
});
