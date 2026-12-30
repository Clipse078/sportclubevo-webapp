// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import DevelopmentSprintBoard from "../DevelopmentSprintBoard";

vi.mock("../SprintInlineTaskCreate", () => ({ default: ({ onCreated }: { onCreated: (id: string) => void }) => (
  <><input aria-label="Entwurf" /><button onClick={() => onCreated("saved")}>Speichern</button></>
) }));
vi.mock("../SprintBoardWorkspaceToolbar", () => ({ default: () => null }));
vi.mock("../SprintTaskTitleLink", () => ({ default: ({ title }: { title: string }) => <a href="/task">{title}</a> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = {
  taskId: "qa-card", title: "Planung", status: "OPEN", column: "OPEN", priority: "NORMAL",
  dueAt: "2020-01-01T00:00:00Z", assignees: [],
};

it("restores a dropped card when the connection is lost and keeps the board usable", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ columns: { OPEN: [card] } }))
    .mockRejectedValueOnce(new TypeError("offline"));
  vi.stubGlobal("fetch", request);
  const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage />);
  const original = (await view.findByText("Planung")).closest("section");
  const destination = view.getByRole("region", { name: "In Arbeit" });
  const handle = await view.findByTestId("sprint-board-drag-handle-qa-card");
  const dataTransfer = { setData: vi.fn(), getData: () => card.taskId };
  fireEvent.dragStart(handle, { dataTransfer });
  fireEvent.drop(destination, { dataTransfer });
  fireEvent.dragEnd(handle, { dataTransfer });
  await waitFor(() => expect(view.getByRole("alert").textContent).toContain("Verbindungsfehler"));
  expect(view.getByText("Planung").closest("section")).toBe(original);
  expect(request).toHaveBeenCalledTimes(2);
});

it("does not mark a completed card overdue on a read-only board", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ columns: {
    DONE: [{ ...card, status: "DONE", column: "DONE" }],
  } })));
  const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage={false} />);
  await view.findByText("Planung");
  expect(view.queryByText(/überfällig/i)).toBeNull();
  expect(view.queryByTestId("sprint-board-drag-handle-qa-card")).toBeNull();
});

for (const confirmed of [true, false]) {
  it(confirmed ? "refreshes once after a confirmed move" : "rolls back an unconfirmed move", async () => {
    const moved = { ...card, status: "IN_PROGRESS", column: "IN_PROGRESS" };
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ columns: { OPEN: [card] } }))
      .mockResolvedValueOnce(Response.json(confirmed ? { task: { ...moved, id: moved.taskId } } : {}))
      .mockResolvedValueOnce(Response.json({ columns: { IN_PROGRESS: [moved] } }));
    vi.stubGlobal("fetch", request);
    const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage />);
    const handle = await view.findByTestId("sprint-board-drag-handle-qa-card");
    const dataTransfer = { setData: vi.fn(), getData: () => card.taskId };
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.drop(view.getByRole("region", { name: "In Arbeit" }), { dataTransfer });
    fireEvent.dragEnd(handle, { dataTransfer });
    if (confirmed) {
      await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
      await view.findByTestId("sprint-board-drag-handle-qa-card");
    } else {
      expect((await view.findByRole("alert")).textContent).toContain("nicht bestätigt");
      expect(request).toHaveBeenCalledTimes(2);
    }
    expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ currentStatus: "OPEN", status: "IN_PROGRESS" });
    expect(view.getByText("Planung").closest("section")?.getAttribute("aria-label"))
      .toBe(confirmed ? "In Arbeit" : "Offen");
  });
}

it("reloads after a conflicting phase move without repeating the write",async()=>{
  const request = vi.fn().mockResolvedValueOnce(Response.json({columns:{OPEN:[card]}}))
    .mockResolvedValueOnce(Response.json({error:"Anderer Stand"},{status:409}))
    .mockResolvedValueOnce(Response.json({columns:{DONE:[{...card,status:"DONE",column:"DONE"}]}}));
  vi.stubGlobal("fetch",request);
  const view=render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage/>);
  fireEvent.change(await view.findByTestId("vereinsentwicklung-task-status-select-qa-card"),{target:{value:"WAITING"}});
  await waitFor(()=>expect(view.getByText("Planung").closest("section")?.getAttribute("aria-label")).toBe("Erledigt"));
  expect(view.getByRole("alert").textContent).toContain("Anderer Stand");
  expect(request.mock.calls.map(([,init])=>init.method??"GET")).toEqual(["GET","PATCH","GET"]);
});

it("keeps task order and the creation draft across phone moves, filters and resizing", async () => {
  let resize = () => {};
  const media = { matches: true, addEventListener: (_: string, fn: () => void) => { resize = fn; }, removeEventListener: vi.fn() };
  vi.stubGlobal("matchMedia", () => media);
  const other = { ...card, taskId: "other", title: "Einladung" };
  const done = { ...card, status: "DONE", column: "DONE" };
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ columns: { OPEN: [card, other] } }))
    .mockResolvedValueOnce(Response.json({ task: { ...done, id: done.taskId } }))
    .mockResolvedValueOnce(Response.json({ columns: { OPEN: [other], DONE: [done] } }));
  vi.stubGlobal("fetch", request);
  const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage />);
  const filter = await view.findByLabelText("Aufgaben nach Status");
  expect(view.queryByText("Leer")).toBeNull();
  expect(view.queryByTestId("sprint-board-drag-handle-qa-card")).toBeNull();
  const draft = view.getByLabelText("Entwurf") as HTMLInputElement;
  fireEvent.change(draft, { target: { value: "Plan" } });
  const control = view.getByTestId("vereinsentwicklung-task-status-select-qa-card");
  fireEvent.change(control, { target: { value: "DONE" } });
  await view.findByText("Erledigt (1)");
  expect(request.mock.calls[0][0]).toContain("/board?view=cards");
  expect(view.getByText("1 von 2 erledigt")).toBeTruthy();
  const progress = view.getByRole("progressbar") as HTMLProgressElement;
  expect(progress.max).toBe(2);
  expect(progress.value).toBe(1);
  expect(view.getAllByRole("article")[0].contains(control)).toBe(true);
  fireEvent.change(filter, { target: { value: "DONE" } });
  expect(view.queryByText("Einladung")).toBeNull();
  expect(view.getByText("1 von 2 erledigt")).toBeTruthy();
  fireEvent.change(filter, { target: { value: "WAITING" } });
  expect(view.getByText(/Keine Aufgaben passen/)).toBeTruthy();
  media.matches = false;
  await act(async () => resize());
  expect(view.getByText("Einladung")).toBeTruthy();
  expect(view.getByTestId("sprint-board-drag-handle-qa-card")).toBeTruthy();
  expect(view.getByLabelText("Entwurf")).toBe(draft);
  expect(draft.value).toBe("Plan");
  expect(request).toHaveBeenCalledTimes(3);
});

it("keeps cancelled phone tasks visible but read only even for managers", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ columns: {
    CANCELLED: [{ ...card, status: "CANCELLED", column: "CANCELLED" }],
  } })));
  const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage />);
  await view.findByText("Abgebrochen (1)");
  expect(view.getByText("Planung")).toBeTruthy();
  expect(view.queryByTestId("vereinsentwicklung-task-status-select-qa-card")).toBeNull();
});

it("hides task creation in completed phases", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ columns: { OPEN: [card] } })));
  const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage completed />);
  await view.findByText("Planung");
  expect(view.queryByLabelText("Entwurf")).toBeNull();
});

it("keeps status editing independent from creation permission", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ columns: { OPEN: [card] } })));
  const view = render(<DevelopmentSprintBoard sprintId="qa" currentUserId="qa" canManage canCreateTasks={false} />);
  await view.findByTestId("vereinsentwicklung-task-status-select-qa-card");
  expect(view.queryByLabelText("Entwurf")).toBeNull();
});

it("focuses the exact created task after the refreshed board arrives, even with duplicate titles", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ columns: { OPEN: [card] } }))
    .mockResolvedValueOnce(Response.json({ columns: { OPEN: [card, { ...card, taskId: "saved" }] } }));
  vi.stubGlobal("fetch", request);
  const view = render(<DevelopmentSprintBoard canCreateTasks sprintId="qa" currentUserId="qa" canManage />);
  fireEvent.click(await view.findByText("Speichern"));
  await waitFor(() => expect(document.activeElement?.closest("article")?.id).toBe("phase-task-saved"));
  expect(request).toHaveBeenCalledTimes(2);
});


it("clears another phase immediately and ignores its delayed response", async () => {
  let resolveFirst!: (response:Response)=>void;
  let resolveNext!: (response:Response)=>void;
  const request=vi.fn()
    .mockResolvedValueOnce(Response.json({columns:{OPEN:[card]}}))
    .mockReturnValueOnce(new Promise<Response>(resolve=>{resolveFirst=resolve;}))
    .mockReturnValueOnce(new Promise<Response>(resolve=>{resolveNext=resolve;}));
  vi.stubGlobal("fetch",request);
  const view=render(<DevelopmentSprintBoard sprintId="first" canCreateTasks currentUserId="fixture" canManage/>);
  await view.findByText("Planung");
  const visibility=vi.spyOn(document,"visibilityState","get").mockReturnValue("visible");
  try{
    fireEvent(document,new Event("visibilitychange"));
    await waitFor(()=>expect(request).toHaveBeenCalledTimes(2));
    const oldSignal=request.mock.calls[1][1].signal as AbortSignal;
    view.rerender(<DevelopmentSprintBoard sprintId="second" canCreateTasks currentUserId="fixture" canManage/>);
    expect(view.queryByText("Planung")).toBeNull();
    expect(oldSignal.aborted).toBe(true);
    await act(async()=>resolveFirst(Response.json({columns:{OPEN:[{...card,title:"Abandoned response"}]}})));
    expect(view.queryByText("Abandoned response")).toBeNull();
    await act(async()=>resolveNext(Response.json({columns:{OPEN:[{...card,taskId:"second-task",title:"Other phase"}]}})));
    expect(await view.findByText("Other phase")).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(3);
  }finally{visibility.mockRestore();}
});
