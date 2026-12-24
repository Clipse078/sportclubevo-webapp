// @vitest-environment node
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  actor: vi.fn(),
  meetings: vi.fn(),
  initiatives: vi.fn(),
  targets: vi.fn(),
  actions: vi.fn(),
  templates: vi.fn(),
  initiativeCards: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("Not found"); },
  redirect: (url: string) => { throw new Error(`Redirect ${url}`); },
}));
vi.mock("@prisma/client", () => ({
  VisibilityScope: { ORGANISATION: "ORGANISATION", RESTRICTED: "RESTRICTED", PRIVATE: "PRIVATE" },
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: mocks.session }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: mocks.actor }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    meeting: { findMany: mocks.meetings },
    initiative: { findMany: mocks.initiatives },
    target: { findMany: mocks.targets },
    meetingAction: { findMany: mocks.actions },
    communicationTemplate: { findMany: mocks.templates },
  },
}));
vi.mock("@/lib/initiatives/queries", () => ({ getInitiatives: mocks.initiativeCards }));
vi.mock("@/lib/meetings/enrich-meeting-sub-entities", () => ({
  enrichMeetingSubEntitiesWithPersonLabels: vi.fn(),
}));
vi.mock("@/lib/meetings/meeting-list-sort", () => ({ sortMeetingsForList: (value: unknown) => value }));
vi.mock("@/components/ui/page", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/ui/patterns", () => ({
  ListPagePattern: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/admin/vereinsleitung/VereinsleitungDashboard", () => ({ default: () => null }));

import BoardOverview from "@/app/(admin)/vereinsleitung/page";
import {
  getOverdueActions,
  getPendingApprovals,
  getStaleTargets,
} from "@/lib/dashboard/governance-overview";
import { getTargetOverviewCards } from "@/lib/targets/queries";

const user = { id: "operator", effectiveUserId: "staff", activeTenantId: "club-a" };
const actor = {
  tenantId: user.activeTenantId,
  userId: user.effectiveUserId,
  roleKeys: ["scoped-reader"],
  permissionKeys: ["targets.view", "meetings.view", "initiatives.view"],
  orgUnitIds: [],
  targetGroupIds: [],
};
const updatedAt = new Date("2026-09-01T10:00:00Z");
const visible = {
  id: "sample",
  slug: "sample",
  title: "Sichtbarer Eintrag",
  visibilityScope: "ORGANISATION",
  status: "ACTIVE",
  createdByUserId: null,
  visibleRoleRefs: null,
  visibleUserRefs: null,
  visiblePersonRefs: null,
  visibleTeamRefs: null,
  visibleOrgUnitRefs: null,
  updatedAt,
  metrics: [],
};
const privateRecord = {
  ...visible,
  id: "private",
  slug: "private",
  title: "Nicht sichtbarer Eintrag",
  visibilityScope: "RESTRICTED",
  visibleRoleRefs: ["other-role"],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user });
  mocks.actor.mockResolvedValue(actor);
  mocks.targets.mockResolvedValue([visible, privateRecord]);
  mocks.initiatives.mockResolvedValue([visible, privateRecord]);
  mocks.meetings.mockResolvedValue([{ ...visible, status: "PLANNED" }, privateRecord]);
  mocks.actions.mockResolvedValue([
    { id: "a1", title: "Massnahme", owner: null, dueDate: updatedAt, meeting: visible },
    { id: "a2", title: "Verborgene Massnahme", owner: null, dueDate: updatedAt, meeting: privateRecord },
  ]);
  mocks.templates.mockResolvedValue([]);
  mocks.initiativeCards.mockResolvedValue([]);
});

describe("board overview read scope", () => {
  it("matches governance queries to the existing module permissions", async () => {
    const meetingsOnly = { ...actor, permissionKeys: ["meetings.view"] };
    const approvals = await getPendingApprovals(meetingsOnly);
    expect(approvals.map(({ module, id }) => [module, id])).toEqual([["meeting", visible.id]]);
    expect(mocks.meetings).toHaveBeenCalledOnce();
    expect(mocks.meetings.mock.calls[0]?.[0].where.tenantId).toBe(actor.tenantId);
    expect(mocks.targets).not.toHaveBeenCalled();
    expect(mocks.initiatives).not.toHaveBeenCalled();
    expect(await getStaleTargets(meetingsOnly)).toEqual([]);
    expect(mocks.targets).not.toHaveBeenCalled();
  });

  it("returns no overdue actions for a targets-only reader", async () => {
    expect(await getOverdueActions({ ...actor, permissionKeys: ["targets.view"] })).toEqual([]);
    expect(mocks.actions).not.toHaveBeenCalled();
  });

  it("preserves row visibility and tenant scope for a permitted meeting reader", async () => {
    expect((await getOverdueActions(actor)).map(({ id }) => id)).toEqual(["a1"]);
    expect(mocks.actions.mock.calls[0]?.[0].where.meeting).toEqual({ tenantId: actor.tenantId });
  });

  it("keeps the same visibility filter and only requests the first metric in the overview", async () => {
    expect((await getTargetOverviewCards(actor)).map(({ id }) => id)).toEqual([visible.id]);
    const args = mocks.targets.mock.calls[0]?.[0];
    expect(args.where.tenantId).toBe(actor.tenantId);
    expect(args.select.description).toBeUndefined();
    expect(args.select.metrics.take).toBe(1);
  });

  it("uses the selected actor and counts only records the actor may see", async () => {
    const node = await BoardOverview();
    const props = node.props.children.props.children.props;
    expect(mocks.actor).toHaveBeenCalledWith({ id: user.effectiveUserId, roleKeys: [], permissionKeys: [] }, actor.tenantId);
    expect(props.kpis.map(({ value }: { value: number }) => value)).toEqual([1, 1, 1]);
    expect(props.targets.map(({ id }: { id: string }) => id)).toEqual([visible.id]);
    expect(props.meetings.map(({ id }: { id: string }) => id)).toEqual([visible.id]);
  });

  it("omits unauthorized totals and preserves legitimate zero counts", async () => {
    mocks.actor.mockResolvedValue({ ...actor, permissionKeys: ["targets.manage"] });
    mocks.targets.mockResolvedValue([]);
    const node = await BoardOverview();
    const props = node.props.children.props.children.props;
    expect(props.access).toEqual({ targets: true, meetings: false, initiatives: false });
    expect(props.kpis.map(({ value }: { value: number }) => value)).toEqual([0]);
    expect(mocks.meetings).not.toHaveBeenCalled();
    expect(mocks.actions).not.toHaveBeenCalled();
  });

  it.each([
    { ...actor, tenantId: "club-b" },
    { ...actor, userId: "someone-else" },
  ])("rejects a mismatched resolved actor before loading records", async (resolved) => {
    mocks.actor.mockResolvedValue(resolved);
    await expect(BoardOverview()).rejects.toThrow("Not found");
    expect(mocks.targets).not.toHaveBeenCalled();
    expect(mocks.templates).not.toHaveBeenCalled();
  });

  it("redirects anonymous users and requires an active tenant before requesting records", async () => {
    mocks.session.mockResolvedValue(null);
    await expect(BoardOverview()).rejects.toThrow("Redirect /login");
    mocks.session.mockResolvedValue({ user: { id: user.id, activeTenantId: null } });
    await expect(BoardOverview()).rejects.toThrow("Not found");
    expect(mocks.actor).not.toHaveBeenCalled();
    expect(mocks.templates).not.toHaveBeenCalled();
  });
});
