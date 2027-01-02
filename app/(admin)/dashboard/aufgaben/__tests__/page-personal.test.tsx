/**
 * @vitest-environment jsdom
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/aufgaben",
  useSearchParams: () => mockSearchParams,
}));

vi.mock("@/lib/personal-actions/require-module-access", () => ({
  requirePersonalActionsModuleAccess: vi.fn().mockResolvedValue({
    session: { user: { id: "parent-user" } },
    tenantId: "tenant-1",
    capabilities: {
      taskManagement: false,
      personalInbox: true,
      moduleAccess: true,
      permissionKeys: [],
    },
  }),
}));

vi.mock("@/lib/personal-actions", () => ({
  countPersonalActions: vi.fn().mockResolvedValue({
    totalActionable: 1,
    taskActionable: 0,
    attendanceActionable: 1,
    requirementActionable: 0,
  }),
  loadPersonalActions: vi.fn().mockResolvedValue([
    {
      id: "pa-att",
      sourceType: "ATTENDANCE_RESPONSE",
      sourceId: null,
      subject: { personId: "child-1", displayName: "James" },
      title: "Training F2",
      subtitle: "Training · F2",
      dueAt: null,
      status: "ACTIONABLE",
      href: null,
      actionKind: "PARTICIPATION_RESPONSE",
      context: {
        teamDisplayName: "F2",
        eventTitle: "Training F2",
        eventStartAt: "2026-09-21T15:00:00.000Z",
      },
    },
  ]),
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
    firstName: "Parent",
    lastName: "User",
  }),
}));

vi.mock("@/lib/tasks/server-context", () => ({
  getTaskServiceContext: vi.fn(),
}));

vi.mock("@/components/admin/aufgaben/MeineAufgabenQuickCreateDialog", () => ({
  default: () => null,
}));

import AufgabenPage from "../page";

describe("AUFGABEN-05-UI — parent-only Aufgaben page", () => {
  it("K — parent-only ?bereich=verwaltung stays on personal inbox", async () => {
    mockSearchParams = new URLSearchParams({ bereich: "meine" });
    const jsx = await AufgabenPage({
      searchParams: Promise.resolve({ bereich: "verwaltung" }),
    });
    render(jsx);

    expect(screen.getByTestId("personal-actions-inbox")).toBeInTheDocument();
    expect(screen.queryByTestId("aufgaben-management-workspace")).toBeNull();
    expect(screen.queryByTestId("aufgaben-scope-toggle")).toBeNull();
  });

  it("L — unknown bereich falls back to personal inbox", async () => {
    mockSearchParams = new URLSearchParams({ bereich: "meine" });
    const jsx = await AufgabenPage({
      searchParams: Promise.resolve({ bereich: "foo" }),
    });
    render(jsx);
    expect(screen.getByTestId("personal-actions-inbox")).toBeInTheDocument();
  });

  it("P — renders personal inbox without management workspace", async () => {
    mockSearchParams = new URLSearchParams({ bereich: "meine" });
    const jsx = await AufgabenPage({ searchParams: Promise.resolve({}) });
    render(jsx);

    expect(screen.getByTestId("personal-actions-inbox")).toBeInTheDocument();
    expect(screen.getByText("Teilnahme für James bestätigen")).toBeInTheDocument();
    expect(screen.queryByTestId("aufgaben-management-workspace")).toBeNull();
    expect(screen.queryByTestId("aufgaben-scope-toggle")).toBeNull();
  });
});

it("counts the complete inbox in one pass while showing at most 50 items", async () => {
  const { loadPersonalActions, countPersonalActions } = await import("@/lib/personal-actions");
  vi.clearAllMocks();
  vi.mocked(loadPersonalActions).mockResolvedValueOnce(Array.from({ length: 73 }, (_, i) => ({
    id: "task:" + i, sourceType: "TASK" as const, sourceId: String(i), title: "QA " + i,
    dueAt: null, status: "ACTIONABLE" as const, href: null, actionKind: "TASK" as const,
  })));
  render(await AufgabenPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByTestId("personal-inbox-range-summary")).toHaveTextContent(/50.*73/);
  expect(screen.getByText("QA 49")).toBeVisible();
  expect(screen.queryByText("QA 50")).toBeNull();
  expect(loadPersonalActions).toHaveBeenCalledOnce();
  expect(countPersonalActions).not.toHaveBeenCalled();
});


it("does not resolve composer identity for a parent who cannot create tasks", async () => {
  const { getPersonNameByUserId } = await import("@/lib/people/queries");
  const { resolvePersonUserIdentityByUserId } = await import("@/lib/people/person-user-identity");
  vi.clearAllMocks();
  render(await AufgabenPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByTestId("personal-actions-inbox")).toBeInTheDocument();
  expect(screen.queryByTestId("aufgaben-workspace-create-open")).toBeNull();
  expect(getPersonNameByUserId).not.toHaveBeenCalled();
  expect(resolvePersonUserIdentityByUserId).not.toHaveBeenCalled();
});

it("starts the authorized inbox and both composer reads without waiting for either identity read", async () => {
  const { requirePersonalActionsModuleAccess } = await import("@/lib/personal-actions/require-module-access");
  const { loadPersonalActions } = await import("@/lib/personal-actions");
  const { getPersonNameByUserId } = await import("@/lib/people/queries");
  const { resolvePersonUserIdentityByUserId } = await import("@/lib/people/person-user-identity");
  const gate = await requirePersonalActionsModuleAccess();
  vi.clearAllMocks();
  vi.mocked(requirePersonalActionsModuleAccess).mockResolvedValueOnce({
    ...gate,
    capabilities: { ...gate.capabilities, permissionKeys: ["tasks.view", "tasks.create"] },
  });
  let releaseName!: (value: null) => void;
  let releaseIdentity!: (value: null) => void;
  vi.mocked(getPersonNameByUserId).mockImplementationOnce(() => new Promise(resolve => { releaseName = resolve; }));
  vi.mocked(resolvePersonUserIdentityByUserId).mockImplementationOnce(() => new Promise(resolve => { releaseIdentity = resolve; }));
  const page = AufgabenPage({ searchParams: Promise.resolve({}) });
  try {
    await vi.waitFor(() => {
      expect(loadPersonalActions).toHaveBeenCalledWith({ tenantId: "tenant-1", userId: "parent-user", permissionKeys: ["tasks.view", "tasks.create"] });
      expect(getPersonNameByUserId).toHaveBeenCalledWith("parent-user");
      expect(resolvePersonUserIdentityByUserId).toHaveBeenCalledWith("tenant-1", "parent-user");
    });
  } finally {
    releaseName?.(null);
    releaseIdentity?.(null);
  }
  render(await page);
  expect(screen.getByTestId("personal-actions-inbox")).toBeInTheDocument();
  expect(screen.getByTestId("aufgaben-workspace-create-open")).toBeVisible();
});
