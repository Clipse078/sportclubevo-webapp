import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EventsPage from "@/app/(admin)/dashboard/events/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const auth = vi.hoisted(() => ({
  gate: vi.fn(),
  tenant: vi.fn(),
  resolve: vi.fn(),
  events: vi.fn(),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: auth.gate }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: auth.resolve }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireActiveTenantId: auth.tenant }));
vi.mock("@/lib/events/queries", () => ({ getEventsListData: auth.events }));
vi.mock("@/lib/teams/queries", () => ({
  getAvailableTeamSeasons: async () => [{ key: "current", isActive: true }],
}));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame", () => ({
  PlanningActivitiesPageFrame: ({ primaryAction, children }: { primaryAction?: ReactNode; children: ReactNode }) =>
    <main>{primaryAction}{children}</main>,
}));
vi.mock("@/components/admin/shared/SeasonContextSelector", () => ({ default: () => null }));
vi.mock("@/components/icons/domain-sce-icon-components", () => ({
  TournamentSceIcon: () => null, TrainingSceIcon: () => null,
}));
vi.mock("next/link", () => ({ default: "a" }));

describe("Events overview action scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.gate.mockResolvedValue({ user: { id: "actor", effectiveUserId: "subject" } });
    auth.tenant.mockResolvedValue("A");
    auth.events.mockResolvedValue([
      { type: "MATCH", season: { key: "current" } },
      { type: "MATCH", season: { key: "other" } },
    ]);
  });

  it.each([
    { tenant: [P.EVENTS_VIEW], platform: [], create: 0, imports: 0 },
    { tenant: [P.EVENTS_VIEW, P.EVENTS_IMPORT], platform: [], create: 0, imports: 2 },
    { tenant: [P.EVENTS_MANAGE], platform: [], create: 4, imports: 2 },
    { tenant: [], platform: [P.EVENTS_MANAGE], create: 4, imports: 2 },
  ])("uses tenant $tenant and platform $platform", async ({ tenant, platform, create, imports }) => {
    auth.resolve.mockResolvedValue({ platform, tenant });
    const html = renderToStaticMarkup(await EventsPage({}));
    expect(auth.gate).toHaveBeenCalledWith([P.EVENTS_VIEW, P.EVENTS_MANAGE]);
    expect(auth.resolve).toHaveBeenCalledWith("subject", "A");
    expect(auth.events).toHaveBeenCalledWith("A");
    expect(html.match(/href="[^"]+\/new"/g) ?? []).toHaveLength(create);
    expect(html.match(/href="\/dashboard\/events\/import"/g) ?? []).toHaveLength(imports);
    expect(html.match(/sce-count-badge">1</g) ?? []).toHaveLength(1);
  });

  it("recomputes controls for the selected tenant", async () => {
    auth.resolve.mockImplementation(async (_: string, tenant: string) => ({
      platform: [], tenant: [tenant === "A" ? P.EVENTS_MANAGE : P.EVENTS_VIEW],
    }));
    expect(renderToStaticMarkup(await EventsPage({}))).toContain("/matches/new");
    auth.tenant.mockResolvedValue("B");
    expect(renderToStaticMarkup(await EventsPage({}))).not.toContain("href=");
    expect(auth.events).toHaveBeenLastCalledWith("B");
  });

  it("does not query events when the route gate rejects access", async () => {
    auth.gate.mockRejectedValueOnce(new Error("denied"));
    await expect(EventsPage({})).rejects.toThrow("denied");
    expect(auth.events).not.toHaveBeenCalled();
    expect(auth.resolve).not.toHaveBeenCalled();
  });
});
