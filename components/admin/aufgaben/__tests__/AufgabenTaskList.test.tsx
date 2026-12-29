/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { assignAufgabeAction, completeAufgabeAction } from "@/app/(admin)/dashboard/aufgaben/actions";
import AufgabenTaskList from "../AufgabenTaskList";
import type { TaskDto } from "@/lib/tasks/types";
import type { TaskManagementListItem } from "@/lib/tasks/management-service";

const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tasks/notify-personal-task-change", () => ({ notifyPersonalTaskChange: notify }));

vi.mock("@/app/(admin)/dashboard/aufgaben/actions", () => ({
  assignAufgabeAction: vi.fn().mockResolvedValue({ ok: true }),
  completeAufgabeAction: vi.fn().mockResolvedValue({ ok: true }),
  updateAufgabeStatusAction: vi.fn().mockResolvedValue({ ok: true }),
}));

const baseTask = {
  id: "task-1",
  tenantId: "tenant-1",
  title: "Heimturnier F2 vorbereiten",
  description: null,
  status: "OPEN" as const,
  priority: "HIGH" as const,
  dueAt: "2026-10-17T12:00:00.000Z",
  reminder1At: null,
  reminder2At: null,
  reminder1PresetKey: null,
  reminder2PresetKey: null,
  completedAt: null,
  contextType: null,
  contextId: null,
  primaryInitiativeId: null,
  orgUnitId: null,
  visibilityScope: "ASSIGNEES_ONLY",
  publicReference: null,
  parentTaskId: null,
  taskSeriesId: null,
  createdByUserId: "user-1",
  createdAt: "2026-09-01T10:00:00.000Z",
  updatedAt: "2026-09-01T10:00:00.000Z",
  assignees: [
    {
      userId: "user-2",
      firstName: "Michael",
      lastName: "Muster",
      displayName: "Michael Muster",
      assignedAt: "2026-09-01T10:00:00.000Z",
    },
  ],
} satisfies TaskDto;

const item: TaskManagementListItem = {
  task: baseTask,
  parentTask: null,
  subtasks: [
    {
      ...baseTask,
      id: "sub-1",
      parentTaskId: "task-1",
      title: "Plätze reservieren",
      status: "DONE",
    },
    {
      ...baseTask,
      id: "sub-2",
      parentTaskId: "task-1",
      title: "Gegner bestätigen",
      status: "OPEN",
    },
  ],
  progress: {
    completedCount: 1,
    totalCount: 2,
    percent: 50,
    label: "1 / 2 erledigt",
  },
  seriesRecurrenceLabel: null,
  context: null,
  expandable: true,
  organisationLabel: "Keine Organisationseinheit",
  visibilityLabel: "Zugewiesene Personen",
};

describe("AufgabenTaskList", () => {
  it("renders root task progress and expands subtasks", () => {
    render(
      <AufgabenTaskList
        items={[item]}
        locale="de-CH"
        timeZone="Europe/Zurich"
        canAssign
        canComplete
        assigneeOptions={[]}
        showParentContext={false}
      />,
    );

    expect(screen.getByText("Heimturnier F2 vorbereiten")).toBeInTheDocument();
    expect(screen.getByTestId("aufgaben-progress-task-1")).toHaveTextContent("1 / 2 erledigt");
    expect(screen.queryByText("Plätze reservieren")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("aufgaben-expand-task-1"));
    expect(screen.getByText("Plätze reservieren")).toBeInTheDocument();
    expect(screen.getByText("Gegner bestätigen")).toBeInTheDocument();
  });

  it("shows parent context for assigned subtasks", () => {
    render(
      <AufgabenTaskList
        items={[
          {
            ...item,
            task: { ...baseTask, id: "sub-2", title: "Gegner bestätigen", parentTaskId: "task-1" },
            parentTask: { id: "task-1", title: "Heimturnier F2 vorbereiten" },
            subtasks: [],
            expandable: false,
          },
        ]}
        locale="de-CH"
        timeZone="Europe/Zurich"
        canAssign={false}
        canComplete
        assigneeOptions={[]}
        showParentContext
      />,
    );

    expect(screen.getByText("↳ Heimturnier F2 vorbereiten")).toBeInTheDocument();
  });
});

it("shows a portrait in the assignment menu and submits the selected user", async () => {
  const option = { userId: "qa-3", firstName: "Kim", lastName: "Test", displayName: "Kim Test", email: "", imageUrl: "/kim.png" };
  render(<AufgabenTaskList items={[item]} locale="de-CH" timeZone="Europe/Zurich" canAssign canComplete
    assigneeOptions={[option]} showParentContext={false} />);
  fireEvent.click(screen.getByTestId("aufgaben-row-menu-task-1"));
  fireEvent.click(screen.getByLabelText("Verantwortliche Person zuweisen"));
  const person = screen.getByRole("button", { name: "Kim Test" });
  expect(person.querySelector("img")?.src).toBe(new URL("/kim.png", document.baseURI).href);
  fireEvent.click(person);
  const form = vi.mocked(assignAufgabeAction).mock.calls.at(-1)?.[0] as FormData;
  expect(form.get("assigneeUserId")).toBe("qa-3");
  expect(form.get("taskId")).toBe("task-1");
  await screen.findByTestId("aufgaben-row-menu-task-1");
});

it("signals other personal dashboards only after a committed task change", async () => {
  notify.mockClear();
  vi.mocked(completeAufgabeAction).mockResolvedValueOnce({ ok: false, message: "Denied" });
  render(<AufgabenTaskList items={[item]} locale="de-CH" timeZone="Europe/Zurich" canAssign canComplete
    assigneeOptions={[]} showParentContext={false} />);
  fireEvent.click(screen.getByTestId("aufgaben-complete-task-1"));
  await waitFor(() => expect(screen.getByTestId("aufgaben-complete-task-1")).not.toBeDisabled());
  expect(notify).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("aufgaben-complete-task-1"));
  await waitFor(() => expect(notify).toHaveBeenCalledOnce());
});
