import { describe, expect, it, vi, beforeEach } from "vitest";
import { evaluatePublication } from "@/lib/publishing/policy/publication-policy";
import { getPublicEvents } from "@/lib/events/public-event-feed";

const TENANT = "tenant-a";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    event: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";

describe("SCE-EVENTS-01B2 — Ausspielung / Infoboard semantics", () => {
  beforeEach(() => {
    vi.mocked(prisma.event.findMany).mockReset();
  });

  it("Training infoboard still requires infoboardVisible", () => {
    const hidden = {
      tenantId: TENANT,
      type: "TRAINING",
      status: "SCHEDULED",
      infoboardVisible: false,
      websiteVisible: true,
      trainingsplanVisible: true,
      homeAway: null,
    };
    expect(evaluatePublication(hidden, "INFOBOARD_SCREEN_1", TENANT).reason).toBe("INFOBOARD_HIDDEN");
  });

  it("Match infoboard still requires infoboardVisible", () => {
    const hidden = {
      tenantId: TENANT,
      type: "MATCH",
      status: "SCHEDULED",
      infoboardVisible: false,
      websiteVisible: true,
      trainingsplanVisible: false,
      homeAway: "HOME",
    };
    expect(evaluatePublication(hidden, "INFOBOARD_SCREEN_1", TENANT).reason).toBe("INFOBOARD_HIDDEN");
  });

  it("Tournament infoboard still requires infoboardVisible", () => {
    const hidden = {
      tenantId: TENANT,
      type: "TOURNAMENT",
      status: "SCHEDULED",
      infoboardVisible: false,
      websiteVisible: true,
      trainingsplanVisible: false,
      homeAway: null,
    };
    expect(evaluatePublication(hidden, "INFOBOARD_SCREEN_1", TENANT).reason).toBe("INFOBOARD_HIDDEN");
  });

  it("Veranstaltung (OTHER) is excluded on both Infoboard screens", () => {
    const clubEvent = {
      tenantId: TENANT,
      type: "OTHER",
      status: "SCHEDULED",
      infoboardVisible: false,
      websiteVisible: false,
      trainingsplanVisible: false,
      homeAway: null,
    };
    for (const channel of ["INFOBOARD_SCREEN_1", "INFOBOARD_SCREEN_2"] as const) {
      expect(evaluatePublication(clubEvent, channel, TENANT)).toEqual({
        eligible: false,
        reason: "TYPE_MISMATCH",
      });
    }
  });

  it("legacy Infoboard feed never widens opt-in and home-match rules", async () => {
    const base = {
      tenantId: TENANT,
      title: "Synthetic",
      infoboardVisible: true,
      websiteVisible: false,
      status: "SCHEDULED",
      homeAway: null,
    };
    vi.mocked(prisma.event.findMany).mockResolvedValue([
      { ...base, id: "training", type: "TRAINING" },
      { ...base, id: "tournament", type: "TOURNAMENT" },
      { ...base, id: "home", type: "MATCH", homeAway: " home " },
      { ...base, id: "away", type: "MATCH", homeAway: "AWAY" },
      { ...base, id: "unknown", type: "MATCH", homeAway: "HOMEWOOD" },
      { ...base, id: "hidden", type: "TRAINING", infoboardVisible: false },
      { ...base, id: "foreign", type: "TRAINING", tenantId: "tenant-b" },
      { ...base, id: "draft", type: "TRAINING", status: "DRAFT" },
      { ...base, id: "other", type: "OTHER", infoboardVisible: true },
    ] as never);
    const result = await getPublicEvents({ surface: "infoboard", tenantId: TENANT });
    expect(result.map((event) => event.id)).toEqual(["training", "tournament", "home"]);
    const where = vi.mocked(prisma.event.findMany).mock.calls[0]![0]!.where;
    expect(where).toMatchObject({
      tenantId: TENANT,
      infoboardVisible: true,
      type: { in: ["TRAINING", "MATCH", "TOURNAMENT"] },
      reviewStage: { in: ["APPROVED", "PUBLISHED"] },
    });
    expect(where).not.toHaveProperty("websiteVisible");
  });

  it("a mixed requester type filter cannot widen the channel", async () => {
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);
    await getPublicEvents({ surface: "infoboard", tenantId: TENANT, eventTypes: ["OTHER", "TRAINING"] });
    expect(vi.mocked(prisma.event.findMany).mock.calls[0]![0]!.where).toMatchObject({
      type: { in: ["TRAINING"] },
      infoboardVisible: true,
    });
  });

  it("wochenplan surface still requires websiteVisible and wochenplanVisible", async () => {
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);

    await getPublicEvents({ surface: "wochenplan", tenantId: TENANT, eventTypes: ["OTHER"] });

    const where = vi.mocked(prisma.event.findMany).mock.calls[0]![0]!.where as Record<
      string,
      unknown
    >;
    expect(where.websiteVisible).toBe(true);
    expect(where.wochenplanVisible).toBe(true);
  });

  it("website club-events surface requires websiteVisible only", async () => {
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);

    await getPublicEvents({ surface: "all", tenantId: TENANT, eventTypes: ["OTHER"] });

    const where = vi.mocked(prisma.event.findMany).mock.calls[0]![0]!.where as Record<
      string,
      unknown
    >;
    expect(where.websiteVisible).toBe(true);
    expect(where.wochenplanVisible).toBeUndefined();
  });
});
