import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { PersonalDashboardSectionContext } from "@/lib/dashboard/personal-dashboard-section-loaders";

const loadProgramme = vi.fn();
const loadWork = vi.fn();
const loadTasks = vi.fn();
const loadSecondary = vi.fn();
const readModelEnabled = vi.fn(() => false);

vi.mock("@/lib/dashboard/personal-dashboard-section-loaders", () => ({
  personalDashboardUsesSharedReadModelCore: () => readModelEnabled(),
  loadPersonalDashboardProgrammeSection: (...args: unknown[]) => loadProgramme(...args),
  loadPersonalDashboardWorkSection: (...args: unknown[]) => loadWork(...args),
  loadPersonalDashboardTasksSection: (...args: unknown[]) => loadTasks(...args),
  loadPersonalDashboardSecondarySection: (...args: unknown[]) => loadSecondary(...args),
}));

import {
  loadPersonalDashboardAttentionSectionOutcome,
  loadPersonalDashboardProgrammeSectionOutcome,
  loadPersonalDashboardSecondarySectionOutcome,
  loadPersonalDashboardTasksSectionOutcome,
  personalDashboardSectionLoadingSemantics,
} from "@/lib/dashboard/personal-dashboard-section-status";

const ctx: PersonalDashboardSectionContext = {
  tenantId: "tenant-1",
  userId: "user-1",
  actor: { tenantId: "tenant-1", userId: "user-1", permissionKeys: [PERMISSIONS.TASKS_VIEW] },
  fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" },
  permissionKeys: [PERMISSIONS.TASKS_VIEW],
};

describe("personal-dashboard section outcomes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readModelEnabled.mockReturnValue(false);
  });

  afterEach(() => {
    readModelEnabled.mockReturnValue(false);
  });

  it("maps programme unsupported to unavailable (not empty success)", async () => {
    loadProgramme.mockResolvedValue({
      groups: [],
      programmeSupported: false,
      programmeItems: [],
      monthParam: "2026-11",
      navigation: { previousMonthHref: "/", nextMonthHref: "/", todayHref: "/" },
    });

    const outcome = await loadPersonalDashboardProgrammeSectionOutcome(ctx);
    expect(outcome).toEqual({
      kind: "unavailable",
      section: "programme",
      reason: "not_supported",
    });
  });

  it("maps programme success with no rows to empty success", async () => {
    loadProgramme.mockResolvedValue({
      groups: [],
      programmeSupported: true,
      programmeItems: [],
      monthParam: "2026-11",
      navigation: { previousMonthHref: "/", nextMonthHref: "/", todayHref: "/" },
    });

    const outcome = await loadPersonalDashboardProgrammeSectionOutcome(ctx);
    expect(outcome.kind).toBe("success");
    if (outcome.kind === "success") {
      expect(outcome.isEmpty).toBe(true);
    }
  });

  it("maps loader throws to retryable failure", async () => {
    loadProgramme.mockRejectedValue(new Error("timeout"));

    const outcome = await loadPersonalDashboardProgrammeSectionOutcome(ctx);
    expect(outcome.kind).toBe("failed");
    if (outcome.kind === "failed") {
      expect(outcome.retryable).toBe(true);
      expect(outcome.section).toBe("programme");
    }
  });

  it("recovery: failure then success on retry", async () => {
    loadProgramme
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce({
        groups: [{ dayKey: "d", labelKind: "today", items: [{ id: "1" }] }],
        programmeSupported: true,
        programmeItems: [],
        monthParam: "2026-11",
        navigation: { previousMonthHref: "/", nextMonthHref: "/", todayHref: "/" },
      });

    const failed = await loadPersonalDashboardProgrammeSectionOutcome(ctx);
    expect(failed.kind).toBe("failed");

    const recovered = await loadPersonalDashboardProgrammeSectionOutcome(ctx);
    expect(recovered.kind).toBe("success");
  });

  it("distinguishes attention unauthorized from failed load", async () => {
    loadWork.mockResolvedValue({
      attention: { authorized: false, items: [], totalCount: 0, viewAllHref: null },
      tasks: { authorized: false, preview: [] },
    });

    const outcome = await loadPersonalDashboardAttentionSectionOutcome(ctx);
    expect(outcome).toEqual({
      kind: "unavailable",
      section: "attention",
      reason: "not_authorized",
    });
  });

  it("marks attention operational degradation without treating it as empty failure", async () => {
    loadWork.mockResolvedValue({
      attention: {
        authorized: true,
        items: [{ id: "a", title: "t", sourceType: "TASK" }],
        totalCount: 1,
        viewAllHref: "/inbox",
        operationalSourcesDegraded: true,
      },
      tasks: { authorized: true, preview: [] },
    });

    loadTasks.mockResolvedValueOnce({ authorized: true, count: 2, urgency: { overdueCount: 2 } });
    const attention = await loadPersonalDashboardAttentionSectionOutcome(ctx);
    expect(attention.kind).toBe("success");
    if (attention.kind === "success") {
      expect(attention.data.attention.items).toEqual([
        expect.objectContaining({ id: "live-overdue-tasks", title: "2 überfällige Aufgaben" }),
      ]);
      expect(attention.data.attention.totalCount).toBe(1);
      expect(attention.degraded).toBe(true);
      expect(attention.isEmpty).toBe(false);
    }
  });

  it("does not report all-clear when the live task source fails and only stale tasks remain", async () => {
    loadWork.mockResolvedValue({
      attention: {
        authorized: true, items: [{ id: "stale", title: "old task", sourceType: "TASK" }],
        totalCount: 1, viewAllHref: "/inbox",
      },
      tasks: { authorized: true, preview: [] },
    });
    loadTasks.mockRejectedValueOnce(new Error("private database error"));
    const outcome = await loadPersonalDashboardAttentionSectionOutcome(ctx);
    expect(outcome).toMatchObject({
      kind: "success", section: "attention", degraded: true, isEmpty: false,
      data: { attention: { items: [], totalCount: 0 } },
    });
    expect(JSON.stringify(outcome)).not.toContain("private database error");
    expect(JSON.stringify(outcome)).not.toContain("old task");
    loadTasks.mockResolvedValueOnce({ authorized: true, count: 1, urgency: { overdueCount: 1 } });
    expect(await loadPersonalDashboardAttentionSectionOutcome(ctx)).toMatchObject({
      kind: "success", degraded: false, isEmpty: false,
      data: { attention: { items: [{ id: "live-overdue-tasks", title: "1 überfällige Aufgabe" }], totalCount: 1 } },
    });
  });

  it("preserves independently authorized attention rows while live tasks fail", async () => {
    const independent = { id: "expense", title: "Review", sourceType: "EXPENSE" };
    loadWork.mockResolvedValue({
      attention: {
        authorized: true, items: [{ id: "stale", title: "old task", sourceType: "TASK" }, independent],
        totalCount: 2, viewAllHref: "/inbox",
      },
      tasks: { authorized: true, preview: [] },
    });
    loadTasks.mockRejectedValueOnce(new Error("timeout"));
    expect(await loadPersonalDashboardAttentionSectionOutcome(ctx)).toMatchObject({
      kind: "success", degraded: true, isEmpty: false,
      data: { attention: { items: [independent], totalCount: 1 } },
    });
  });

  it("treats unauthorized tasks as unavailable, not as a failed attention source", async () => {
    loadWork.mockResolvedValue({
      attention: {
        authorized: true, items: [{ id: "stale", title: "old task", sourceType: "TASK" }],
        totalCount: 1, viewAllHref: "/inbox",
      },
      tasks: { authorized: false, preview: [] },
    });
    loadTasks.mockResolvedValueOnce({ authorized: false, count: null, preview: [] });
    expect(await loadPersonalDashboardAttentionSectionOutcome(ctx)).toMatchObject({
      kind: "success", degraded: false, isEmpty: true,
      data: { attention: { items: [], totalCount: 0 } },
    });
  });

  it("keeps an empty operationally degraded attention source distinct from all-clear", async () => {
    loadWork.mockResolvedValue({
      attention: { authorized: true, items: [], totalCount: 0, viewAllHref: "/inbox", operationalSourcesDegraded: true },
      tasks: { authorized: true, preview: [] },
    });
    loadTasks.mockResolvedValueOnce({ authorized: true, count: 0, urgency: { overdueCount: 0 } });
    expect(await loadPersonalDashboardAttentionSectionOutcome(ctx)).toMatchObject({
      kind: "success", degraded: true, isEmpty: false,
    });
  });

  it("maps tasks unauthorized to unavailable", async () => {
    loadTasks.mockResolvedValue({ authorized: false, count: null, preview: [] });

    const outcome = await loadPersonalDashboardTasksSectionOutcome(ctx);
    expect(outcome).toEqual({
      kind: "unavailable",
      section: "tasks",
      reason: "not_authorized",
    });
  });

  it("reads the live task snapshot even if the persisted attention read is unavailable", async () => {
    readModelEnabled.mockReturnValue(true);
    loadWork.mockRejectedValue(new Error("stale projection"));
    loadTasks.mockResolvedValue({ authorized: true, count: 6, preview: [{ id: "urgent" }] });
    const outcome = await loadPersonalDashboardTasksSectionOutcome(ctx);
    expect(outcome).toMatchObject({ kind: "success", isEmpty: false, data: { count: 6 } });
    expect(loadWork).not.toHaveBeenCalled();
  });

  it("distinguishes zero from failures and does not disclose raw database errors", async () => {
    loadTasks.mockResolvedValueOnce({ authorized: true, count: 0, preview: [] })
      .mockRejectedValueOnce(new Error("private query payload"));
    expect(await loadPersonalDashboardTasksSectionOutcome(ctx)).toMatchObject({
      kind: "success", isEmpty: true,
    });
    const failed = await loadPersonalDashboardTasksSectionOutcome(ctx);
    expect(failed).toMatchObject({ kind: "failed", retryable: true });
    expect(JSON.stringify(failed)).not.toContain("private query payload");
  });

  it("secondary failure is isolated from quick-access composition", async () => {
    loadSecondary.mockRejectedValue(new Error("db down"));
    const outcome = await loadPersonalDashboardSecondarySectionOutcome(ctx);
    expect(outcome.kind).toBe("failed");
  });

  it("documents shared read-model core (not independent fetches)", () => {
    readModelEnabled.mockReturnValue(true);
    expect(personalDashboardSectionLoadingSemantics().sharedReadModelCore).toBe(true);
  });
});