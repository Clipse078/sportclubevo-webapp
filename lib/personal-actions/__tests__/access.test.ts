import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}));

vi.mock("../sources/requirement-obligations", () => ({
  countOpenRequirementObligationsForUser: vi.fn().mockResolvedValue(0),
}));

vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { countOpenRequirementObligationsForUser } from "../sources/requirement-obligations";
import {
  loadPersonalActionsModuleCapabilities,
  resolvePersonalActionsModuleCapabilities,
  resolvePersonalParticipationNavCapability,
} from "../access";

function mockParticipationCapable(capable: boolean) {
  vi.mocked(prisma.$queryRaw).mockResolvedValue([{ firstName: "Fixture", lastName: "Member", imageUrl: null, capable }] as never);
}

describe("AUFGABEN-05-UI — personal actions access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("A — parent-only participation capability without tasks.view", async () => {
    mockParticipationCapable(true);

    const capable = await resolvePersonalParticipationNavCapability({
      tenantId: "tenant-a",
      userId: "guardian-user",
    });

    expect(capable).toBe(true);

    const caps = resolvePersonalActionsModuleCapabilities({
      tenantId: "tenant-a",
      userId: "guardian-user",
      permissionKeys: [],
      participationNavCapable: true,
      requirementRecipientCapable: false,
    });

    expect(caps.taskManagement).toBe(false);
    expect(caps.personalInbox).toBe(true);
    expect(caps.moduleAccess).toBe(true);
  });

  it("F — vice president + trainer + parent composes capabilities", () => {
    const caps = resolvePersonalActionsModuleCapabilities({
      tenantId: "tenant-a",
      userId: "vp-user",
      permissionKeys: [
        PERMISSIONS.TASKS_VIEW,
        PERMISSIONS.TASKS_VIEW_ALL,
        PERMISSIONS.TASKS_MANAGE,
        PERMISSIONS.TRAININGS_MANAGE,
      ],
      participationNavCapable: true,
      requirementRecipientCapable: false,
    });

    expect(caps.taskManagement).toBe(true);
    expect(caps.personalInbox).toBe(true);
    expect(caps.moduleAccess).toBe(true);
  });

  it("I — guardian capability remains when zero open obligations (nav question only)", async () => {
    mockParticipationCapable(true);

    const capable = await resolvePersonalParticipationNavCapability({
      tenantId: "tenant-a",
      userId: "guardian-user",
    });
    expect(capable).toBe(true);
  });

  it("N — cross-tenant guardian relationship does not grant tenant-a nav capability", async () => {
    mockParticipationCapable(false);

    const capable = await resolvePersonalParticipationNavCapability({
      tenantId: "tenant-a",
      userId: "user-with-tenant-b-guardian-only",
    });
    expect(capable).toBe(false);
  });

  it("O — cross-tenant squad membership does not grant tenant-a nav capability", async () => {
    mockParticipationCapable(false);

    const capable = await resolvePersonalParticipationNavCapability({
      tenantId: "tenant-a",
      userId: "player-tenant-b-only",
    });
    expect(capable).toBe(false);
  });

  it("S — user without task or participation capability has no module access", () => {
    const caps = resolvePersonalActionsModuleCapabilities({
      tenantId: "tenant-a",
      userId: "plain-user",
      permissionKeys: [PERMISSIONS.EVENTS_VIEW],
      participationNavCapable: false,
      requirementRecipientCapable: false,
    });

    expect(caps.moduleAccess).toBe(false);
  });
});

describe("personal actions module capability read budget", () => {
  const scope = { tenantId: "tenant-a", userId: "actor" };
  beforeEach(() => {
    vi.resetAllMocks();
    mockParticipationCapable(false);
    vi.mocked(countOpenRequirementObligationsForUser).mockResolvedValue(0);
  });

  it("uses only the explicit task view grant without an obligation or participation query", async () => {
    const permissionKeys = [PERMISSIONS.TASKS_VIEW, PERMISSIONS.REQUIREMENTS_VIEW];
    // Neither read can affect the four returned flags for this role.
    vi.mocked(prisma.$queryRaw).mockRejectedValue(new Error("must not read"));
    vi.mocked(countOpenRequirementObligationsForUser).mockRejectedValue(new Error("must not read"));
    const caps = await loadPersonalActionsModuleCapabilities({ ...scope, permissionKeys });
    expect(caps).toEqual({
      permissionKeys, taskManagement: true, requirementManagement: true,
      personalInbox: true, moduleAccess: true,
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(countOpenRequirementObligationsForUser).not.toHaveBeenCalled();
    expect(getRequestEffectivePermissions).not.toHaveBeenCalled();
  });

  it("uses the exact tenant/user effective permissions when no keys were supplied", async () => {
    vi.mocked(getRequestEffectivePermissions).mockResolvedValue({
      platform: [], tenant: [PERMISSIONS.TASKS_VIEW],
    } as Awaited<ReturnType<typeof getRequestEffectivePermissions>>);
    expect(await loadPersonalActionsModuleCapabilities(scope)).toEqual({
      permissionKeys: [PERMISSIONS.TASKS_VIEW], taskManagement: true,
      requirementManagement: false, personalInbox: true, moduleAccess: true,
    });
    expect(getRequestEffectivePermissions).toHaveBeenCalledExactlyOnceWith(scope.userId, scope.tenantId);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(countOpenRequirementObligationsForUser).not.toHaveBeenCalled();
  });

  it("does not infer tasks.view from manage or view_all or skip their recipient reads", async () => {
    const permissionKeys = [PERMISSIONS.TASKS_MANAGE, PERMISSIONS.TASKS_VIEW_ALL];
    expect(await loadPersonalActionsModuleCapabilities({ ...scope, permissionKeys })).toEqual({
      permissionKeys, taskManagement: false, requirementManagement: false,
      personalInbox: false, moduleAccess: false,
    });
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
    expect(countOpenRequirementObligationsForUser).toHaveBeenCalledExactlyOnceWith(scope.tenantId, scope.userId);
  });

  it("preserves a recipient-only inbox and separate management capability", async () => {
    vi.mocked(countOpenRequirementObligationsForUser).mockResolvedValue(1);
    expect(await loadPersonalActionsModuleCapabilities({ ...scope, permissionKeys: [] })).toEqual({
      permissionKeys: [], taskManagement: false, requirementManagement: false,
      personalInbox: true, moduleAccess: true,
    });
    expect(countOpenRequirementObligationsForUser).toHaveBeenCalledExactlyOnceWith(scope.tenantId, scope.userId);
  });

  it("does not cache a task grant across tenants and retains permission-resolution failure", async () => {
    vi.mocked(getRequestEffectivePermissions)
      .mockResolvedValueOnce({ platform: [], tenant: [PERMISSIONS.TASKS_VIEW] } as Awaited<ReturnType<typeof getRequestEffectivePermissions>>)
      .mockResolvedValueOnce({ platform: [], tenant: [] } as Awaited<ReturnType<typeof getRequestEffectivePermissions>>)
      .mockRejectedValueOnce(new Error("permission lookup unavailable"));
    expect((await loadPersonalActionsModuleCapabilities(scope)).personalInbox).toBe(true);
    expect((await loadPersonalActionsModuleCapabilities({ ...scope, tenantId: "other" })).personalInbox).toBe(false);
    expect(countOpenRequirementObligationsForUser).toHaveBeenCalledExactlyOnceWith("other", scope.userId);
    await expect(loadPersonalActionsModuleCapabilities(scope)).rejects.toThrow("permission lookup unavailable");
    expect(countOpenRequirementObligationsForUser).toHaveBeenCalledTimes(1);
  });
});
