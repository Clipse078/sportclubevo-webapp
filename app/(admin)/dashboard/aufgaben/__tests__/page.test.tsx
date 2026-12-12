/**
 * @vitest-environment jsdom
 */

import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/aufgaben",
  useSearchParams: () => mockSearchParams,
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/personal-actions/require-module-access", () => ({
  requirePersonalActionsModuleAccess: vi.fn().mockResolvedValue({
    session: { user: { id: "user-1", firstName: "Test", lastName: "User" } },
    tenantId: "tenant-1",
    capabilities: {
      taskManagement: true,
      requirementManagement: false,
      personalInbox: true,
      moduleAccess: true,
      permissionKeys: ["tasks.view", "tasks.create", "tasks.assign", "tasks.manage"],
    },
  }),
}));

vi.mock("@/lib/personal-actions", () => ({
  loadPersonalActions: vi.fn().mockResolvedValue([]),
  countPersonalActions: vi.fn().mockResolvedValue({
    totalActionable: 0,
    taskActionable: 0,
    attendanceActionable: 0,
    requirementActionable: 0,
  }),
}));

vi.mock("@/lib/tasks/server-context", () => ({
  buildTaskServiceContextForActor: vi.fn().mockResolvedValue({
    tenantId: "tenant-1",
    userId: "user-1",
    permissionKeys: ["tasks.view", "tasks.create", "tasks.assign", "tasks.manage"],
  }),
}));

vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: vi.fn().mockResolvedValue({ timezone: "Europe/Zurich", locale: "de-CH" }),
}));

vi.mock("@/lib/people/queries", () => ({
  getPersonNameByUserId: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/people/person-user-identity", () => ({
  resolvePersonUserIdentityByUserId: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/people/identity", () => ({
  resolveAccountIdentityName: vi.fn().mockReturnValue({
    firstName: "Test",
    lastName: "User",
  }),
}));

vi.mock("@/lib/tasks/task-org-options", () => ({
  loadTaskOrgUnitFilterOptions: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/components/admin/aufgaben/AufgabenWorkspaceCreateChooser", () => ({
  default: () => <div data-testid="aufgaben-create-chooser-stub" />,
}));

vi.mock("@/lib/tasks/queries", () => ({
  listEligibleTaskAssignees: vi.fn().mockResolvedValue([
    {
      userId: "user-2",
      firstName: "Sam",
      lastName: "Staff",
      email: "sam@example.com",
    },
  ]),
}));

vi.mock("@/lib/tasks/management-service", () => ({
  TASK_MANAGEMENT_PAGE_SIZE: 25,
  getTaskManagementSummary: vi.fn().mockResolvedValue({
    open: 3,
    overdue: 1,
    dueThisWeek: 2,
    myOpen: 1,
  }),
  listTaskManagementItems: vi.fn().mockResolvedValue({
    items: [
      {
        task: {
          id: "task-1",
          tenantId: "tenant-1",
          title: "Material bestellen",
          description: null,
          status: "OPEN",
          priority: "NORMAL",
          dueAt: null,
          completedAt: null,
          contextType: null,
          contextId: null,
          parentTaskId: null,
          taskSeriesId: null,
          createdByUserId: "user-1",
          createdAt: "2026-09-01T10:00:00.000Z",
          updatedAt: "2026-09-01T10:00:00.000Z",
          assignees: [],
        },
        parentTask: null,
        subtasks: [],
        progress: {
          completedCount: 0,
          totalCount: 0,
          percent: 0,
          label: "0 / 0 erledigt",
        },
        seriesRecurrenceLabel: null,
        context: null,
        expandable: false,
      },
    ],
    totalCount: 1,
    page: 1,
    pageCount: 1,
  }),
  listTaskSeriesManagementRows: vi.fn().mockResolvedValue({ rows: [], totalCount: 0 }),
}));

vi.mock("@/lib/requirements/server-context", () => ({
  buildRequirementServiceContextForActor: vi.fn().mockResolvedValue({
    tenantId: "tenant-1",
    userId: "user-1",
    permissionKeys: ["requirements.view", "requirements.manage", "requirements.view_aggregate"],
  }),
}));
vi.mock("@/lib/requirements/requirement-authorization", () => ({
  canCreateRequirement: vi.fn().mockReturnValue(true),
}));
vi.mock("@/lib/requirements/management-service", () => ({
  getRequirementManagementSummary: vi.fn(),
  listRequirementManagementItems: vi.fn(),
}));

import AufgabenPage from "../page";
import { requirePersonalActionsModuleAccess } from "@/lib/personal-actions/require-module-access";
import { getRequirementManagementSummary, listRequirementManagementItems } from "@/lib/requirements/management-service";

const taskSession = {
  expires: "2030-01-01T00:00:00.000Z",
  user: {
    id: "user-1", email: "test@example.org", firstName: "T", lastName: "U",
    roleKeys: [], permissionKeys: [], isImpersonating: false,
    activeTenantId: "tenant-1", activeMembershipId: "membership-1",
    availableTenants: [{ id: "tenant-1", key: "test", name: "Testverein" }],
  },
};

describe("AUFGABEN-02 — Aufgaben management page", () => {
  it("renders personal inbox by default for authorized users", async () => {
    mockSearchParams = new URLSearchParams({ bereich: "meine" });
    const jsx = await AufgabenPage({ searchParams: Promise.resolve({}) });
    render(jsx);
    expect(screen.getByTestId("personal-actions-inbox")).toBeInTheDocument();
    expect(screen.getByTestId("personal-inbox-empty")).toBeInTheDocument();
  });

  it("redirects legacy bereich=anforderungen into Verwaltung type filter", async () => {
    vi.mocked(requirePersonalActionsModuleAccess).mockResolvedValueOnce({
      session: taskSession,
      tenantId: "tenant-1",
      capabilities: {
        taskManagement: true,
        requirementManagement: true,
        personalInbox: true,
        moduleAccess: true,
        permissionKeys: ["requirements.view", "requirements.manage", "requirements.view_aggregate"],
      },
    });
    await expect(
      AufgabenPage({
        searchParams: Promise.resolve({ bereich: "anforderungen" }),
      }),
    ).rejects.toThrow(/REDIRECT:.*bereich=verwaltung.*type=requirements/);
  });

  it("renders unified Verwaltung when bereich=verwaltung&type=requirements", async () => {
    vi.mocked(requirePersonalActionsModuleAccess).mockResolvedValueOnce({
      session: taskSession,
      tenantId: "tenant-1",
      capabilities: {
        taskManagement: true,
        requirementManagement: true,
        personalInbox: true,
        moduleAccess: true,
        permissionKeys: ["requirements.view", "requirements.manage", "requirements.view_aggregate"],
      },
    });
    vi.mocked(getRequirementManagementSummary).mockResolvedValueOnce({
      active: 2,
      openRecipients: 5,
      overdue: 1,
      completed: 3,
    });
    vi.mocked(listRequirementManagementItems).mockResolvedValueOnce({
      items: [],
      totalCount: 0,
      page: 1,
      pageCount: 1,
    });
    mockSearchParams = new URLSearchParams({ bereich: "verwaltung", type: "requirements" });
    const jsx = await AufgabenPage({
      searchParams: Promise.resolve({ bereich: "verwaltung", type: "requirements" }),
    });
    render(jsx);
    expect(screen.getByTestId("aufgaben-verwaltung-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("requirements-management-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("aufgaben-bereich-verwaltung")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("R4.4 — unified Verwaltung Alle keeps tasks visible when requirements load fails", async () => {
    vi.mocked(requirePersonalActionsModuleAccess).mockResolvedValueOnce({
      session: taskSession,
      tenantId: "tenant-1",
      capabilities: {
        taskManagement: true,
        requirementManagement: true,
        personalInbox: true,
        moduleAccess: true,
        permissionKeys: ["requirements.view", "requirements.manage", "requirements.view_aggregate"],
      },
    });
    vi.mocked(getRequirementManagementSummary).mockRejectedValueOnce(new Error("req load fail"));
    mockSearchParams = new URLSearchParams({ bereich: "verwaltung" });
    const jsx = await AufgabenPage({
      searchParams: Promise.resolve({ bereich: "verwaltung" }),
    });
    render(jsx);
    expect(screen.getByTestId("verwaltung-unified-requirements-load-error")).toBeInTheDocument();
    expect(screen.getByText("Material bestellen")).toBeInTheDocument();
  });

  it("renders unified Verwaltung Alle when bereich=verwaltung without type filter", async () => {
    vi.mocked(requirePersonalActionsModuleAccess).mockResolvedValueOnce({
      session: taskSession,
      tenantId: "tenant-1",
      capabilities: {
        taskManagement: true,
        requirementManagement: true,
        personalInbox: true,
        moduleAccess: true,
        permissionKeys: ["requirements.view", "requirements.manage", "requirements.view_aggregate"],
      },
    });
    vi.mocked(getRequirementManagementSummary).mockResolvedValueOnce({
      active: 1,
      openRecipients: 2,
      overdue: 0,
      completed: 0,
    });
    vi.mocked(listRequirementManagementItems).mockResolvedValueOnce({
      items: [],
      totalCount: 0,
      page: 1,
      pageCount: 1,
    });
    mockSearchParams = new URLSearchParams({ bereich: "verwaltung" });
    const jsx = await AufgabenPage({
      searchParams: Promise.resolve({ bereich: "verwaltung" }),
    });
    render(jsx);
    expect(screen.getByTestId("aufgaben-verwaltung-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("verwaltung-unified-list")).toBeInTheDocument();
    expect(screen.getByText("Material bestellen")).toBeInTheDocument();
  });

  it("renders management workspace when bereich=verwaltung&type=tasks", async () => {
    mockSearchParams = new URLSearchParams({ bereich: "verwaltung", type: "tasks", view: "MEINE" });
    const jsx = await AufgabenPage({
      searchParams: Promise.resolve({ bereich: "verwaltung", type: "tasks", view: "MEINE" }),
    });
    render(jsx);
    expect(screen.getByTestId("aufgaben-verwaltung-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("aufgaben-management-workspace")).toBeInTheDocument();
    expect(screen.getByText("Material bestellen")).toBeInTheDocument();
    expect(screen.getByTestId("aufgaben-view-meine")).toHaveAttribute("aria-current", "true");
  });
});
