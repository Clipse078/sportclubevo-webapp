/** @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import UmsetzungsplanungTaskScheduleMenu from "../UmsetzungsplanungTaskScheduleMenu";
import { CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY } from "@/lib/club-development/product-copy";

const phaseOptions = [
  { id: "active-1", slug: "saisonstart", title: "Saisonstart Junioren", status: "ACTIVE" as const },
  { id: "planned-1", slug: "trainer", title: "Trainergewinnung", status: "PLANNED" as const },
  { id: "planned-2", slug: "herbst", title: "Trainingsplanung Herbst", status: "PLANNED" as const },
  { id: "done-1", slug: "done", title: "Abgeschlossen", status: "COMPLETED" as const },
];

describe("UmsetzungsplanungTaskScheduleMenu", () => {
  it("does not read phase entries until the task menu opens", () => {
    const read = vi.fn(() => "PLANNED" as const);
    const options = [{id:"later",slug:"later",title:"Herbst",get status(){return read()}}];
    render(<UmsetzungsplanungTaskScheduleMenu taskId="task" taskTitle="Aufgabe"
      phaseOptions={options} canSchedule onMoveToPhase={vi.fn()} testId="deferred" />);
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("deferred-trigger"));
    expect(screen.getByRole("menuitem",{name:"Herbst"})).toBeTruthy();
  });

  it("lists named phase destinations at the first menu level under Laufend and Geplant", () => {
    const onMoveToPhase = vi.fn();
    render(
      <UmsetzungsplanungTaskScheduleMenu
        taskId="task-1"
        taskTitle="Testaufgabe"
        phaseOptions={phaseOptions}
        canSchedule
        onMoveToPhase={onMoveToPhase}
        testId="schedule-menu"
      />,
    );

    fireEvent.click(screen.getByTestId("schedule-menu-trigger"));

    const menu = screen.getByTestId("schedule-menu-menu");
    expect(menu).toBeTruthy();
    expect(menu.getAttribute("data-sce-theme")).toBe("white");
    expect(screen.getByText(CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.taskMoveToPhaseMenuHeading)).toBeTruthy();
    expect(screen.getByText("Laufend")).toBeTruthy();
    expect(screen.getByText("Geplant")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Saisonstart Junioren" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Trainergewinnung" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Trainingsplanung Herbst" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Abgeschlossen" })).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Trainergewinnung" }));
    expect(onMoveToPhase).toHaveBeenCalledWith("task-1", "planned-1");
  });

  it("excludes the source phase from destination actions", () => {
    render(
      <UmsetzungsplanungTaskScheduleMenu
        taskId="task-1"
        taskTitle="Testaufgabe"
        phaseOptions={phaseOptions}
        sourcePhaseId="planned-1"
        canSchedule
        onMoveToPhase={vi.fn()}
        testId="schedule-menu"
      />,
    );

    fireEvent.click(screen.getByTestId("schedule-menu-trigger"));
    expect(screen.queryByRole("menuitem", { name: "Trainergewinnung" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Saisonstart Junioren" })).toBeTruthy();
  });

  it("opens with empty destination copy when no eligible phases exist", () => {
    render(
      <UmsetzungsplanungTaskScheduleMenu
        taskId="task-1"
        taskTitle="Testaufgabe"
        phaseOptions={[]}
        canSchedule
        onMoveToPhase={vi.fn()}
        testId="schedule-menu"
      />,
    );

    fireEvent.click(screen.getByTestId("schedule-menu-trigger"));
    const menu = screen.getByTestId("schedule-menu-menu");
    expect(within(menu).getByTestId("schedule-menu-empty")).toBeTruthy();
    expect(within(menu).getByText(CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.taskScheduleDestinationEmpty)).toBeTruthy();
  });

  it("shows Nach Ungeplant only for scheduled tasks when permitted", () => {
    const onReturn = vi.fn().mockResolvedValue(undefined);
    render(
      <UmsetzungsplanungTaskScheduleMenu
        taskId="task-1"
        taskTitle="Testaufgabe"
        phaseOptions={phaseOptions}
        sourcePhaseId="active-1"
        canSchedule
        canReturnToUnplanned
        onMoveToPhase={vi.fn()}
        onReturnToUnplanned={onReturn}
        testId="schedule-menu"
      />,
    );

    fireEvent.click(screen.getByTestId("schedule-menu-trigger"));
    fireEvent.click(screen.getByTestId("schedule-menu-return-unplanned"));
    expect(onReturn).toHaveBeenCalledWith("task-1");
  });

  it("surfaces save errors from move actions", async () => {
    const onMoveToPhase = vi.fn().mockRejectedValue(new Error("Speichern verweigert"));
    render(
      <UmsetzungsplanungTaskScheduleMenu
        taskId="task-1"
        taskTitle="Testaufgabe"
        phaseOptions={phaseOptions}
        canSchedule
        onMoveToPhase={onMoveToPhase}
        testId="schedule-menu"
      />,
    );

    fireEvent.click(screen.getByTestId("schedule-menu-trigger"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Saisonstart Junioren" }));
    await vi.waitFor(() => {
      expect(screen.getByTestId("schedule-menu-error")).toHaveTextContent("Speichern verweigert");
    });
  });

  it("renders a non-interactive trigger when scheduling is denied", () => {
    render(
      <UmsetzungsplanungTaskScheduleMenu
        taskId="task-1"
        taskTitle="Testaufgabe"
        phaseOptions={phaseOptions}
        canSchedule={false}
        onMoveToPhase={vi.fn()}
        testId="schedule-menu"
      />,
    );

    expect(screen.queryByTestId("schedule-menu-trigger")).toBeNull();
  });
});
it("opens from the keyboard, wraps across groups and restores focus on Escape", () => {
  const move = vi.fn();
  render(<UmsetzungsplanungTaskScheduleMenu taskId="a" taskTitle="Saison" phaseOptions={phaseOptions}
    canSchedule onMoveToPhase={move} />);
  const trigger = screen.getByRole("button", { name:"Aktionen für Saison" });
  fireEvent.keyDown(trigger, { key:"ArrowUp" });
  const items = screen.getAllByRole("menuitem");
  expect(document.activeElement).toBe(items[2]);
  fireEvent.keyDown(items[2], { key:"ArrowDown" });
  expect(document.activeElement).toBe(items[0]);
  fireEvent.keyDown(items[0], { key:"End" });
  expect(document.activeElement).toBe(items[2]);
  fireEvent.keyDown(items[2], { key:"Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(move).not.toHaveBeenCalled();
});

it("blocks repeat moves until the first save settles", async () => {
  let finish!: () => void;
  const move = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
  render(<UmsetzungsplanungTaskScheduleMenu taskId="a" taskTitle="Saison" phaseOptions={phaseOptions}
    canSchedule onMoveToPhase={move} />);
  const trigger = screen.getByRole("button", { name:"Aktionen für Saison" });
  fireEvent.click(trigger);
  fireEvent.click(screen.getAllByRole("menuitem")[0]);
  fireEvent.click(trigger);
  expect(screen.queryByRole("menu")).toBeNull();
  expect(move).toHaveBeenCalledTimes(1);
  finish();
  await vi.waitFor(() => expect(trigger.hasAttribute("disabled")).toBe(false));
});
