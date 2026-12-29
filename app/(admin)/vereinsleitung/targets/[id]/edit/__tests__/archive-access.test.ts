import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import EditTargetPage from "../page";

const fixture = vi.hoisted(() => ({
  auth: vi.fn(), actor: vi.fn(), goal: vi.fn(),
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: fixture.auth }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: fixture.actor }));
vi.mock("@/lib/targets/queries", () => ({ getTargetById: fixture.goal }));
vi.mock("@/lib/linking/queries", () => ({ getMeetingLinkOptions: async () => [] }));
vi.mock("@/components/admin/targets/TargetForm", () => ({ default: () => null }));
vi.mock("@/components/admin/targets/TargetLinkEditor", () => ({ default: () => null }));
vi.mock("@/components/admin/targets/TargetInitiativeLinksSection", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  redirect: (href: string) => { throw new Error("Redirect " + href); },
  notFound: () => { throw new Error("Not found"); },
}));

describe("direct Ziel edit bookmarks", () => {
  const visit = () => EditTargetPage({ params: Promise.resolve({ id: "goal" }) });
  const goal = { status: "ACTIVE", strategyLocked: false, metrics: [], title: "Training" };
  const user = { id: "manager", activeTenantId: "club" };
  const detail = "Redirect /vereinsleitung/targets/goal";
  beforeEach(() => {
    fixture.auth.mockResolvedValue({ user });
    fixture.actor.mockResolvedValue({ permissionKeys: [PERMISSIONS.TARGETS_MANAGE] });
    fixture.goal.mockResolvedValue(goal);
  });

  it.each([
    { status: "COMPLETED", strategyLocked: false },
    { status: "CANCELLED", strategyLocked: true },
    { status: "COMPLETED", strategyLocked: true },
  ])("redirects to the detail view for %o", async state => {
    fixture.goal.mockResolvedValue({ ...goal, ...state });
    await expect(visit()).rejects.toThrow(detail);
  });

  it("retains the visibility mask", async () => {
    fixture.goal.mockResolvedValue(null);
    await expect(visit()).rejects.toThrow("Not found");
  });

  it("rejects substituted or read-only sessions", async () => {
    fixture.auth.mockResolvedValueOnce({ user: { ...user, isImpersonating: true } });
    await expect(visit()).rejects.toThrow(detail);
    fixture.actor.mockResolvedValueOnce({ permissionKeys: [PERMISSIONS.TARGETS_VIEW] });
    await expect(visit()).rejects.toThrow(detail);
  });

  it("renders the form for a manager when the goal and strategy are open", async () => {
    await expect(visit()).resolves.toBeTruthy();
  });
});
