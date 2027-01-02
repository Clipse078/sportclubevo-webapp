import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadLiveDashboardProgrammeProjection } from "../read-model/live-programme-projection";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";

const mock = vi.hoisted(() => ({
  meeting: vi.fn(), training: vi.fn(), match: vi.fn(), tournament: vi.fn(),
  brand: vi.fn(), enrich: vi.fn(), actor: vi.fn(),
}));
vi.mock("@/lib/personal-agenda/tenant-programme-branding", () => ({
  loadTenantProgrammeBranding: mock.brand,
  enrichPersonalProgrammeItemsTenantBranding: mock.enrich,
}));
vi.mock("@/lib/personal-agenda/meeting-projection-access", () => ({ filterMeetingProgrammeItemsForLiveActor: mock.meeting }));
vi.mock("@/lib/personal-agenda/live-training-programme-access", () => ({ filterTrainingProgrammeItemsForLiveActor: mock.training }));
vi.mock("@/lib/programme-engine/person-match-relevance", () => ({ filterMatchProgrammeItemsForLiveActor: mock.match }));
vi.mock("@/lib/programme-engine/person-tournament-relevance", () => ({ filterTournamentProgrammeItemsForLiveActor: mock.tournament }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: mock.actor }));

const context: PersonalContext = {
  tenantId: "alpha", userId: "user", personId: "person",
  hasLinkedPerson: true, hasActiveTenantMembership: true,
  teams: [], orgUnits: [], assignments: [],
};
const keys = ["meetings.view", "events.view", "trainings.view"];
const actor = { tenantId: "alpha", userId: "user", permissionKeys: keys };
const branding = { displayName: "Synthetic club", logoUrl: null };
function row(sourceType: PersonalProgrammeItem["sourceType"], id: string): PersonalProgrammeItem {
  return { sourceType, id, title: id, startsAt: new Date("2027-01-02T10:00:00Z"),
    deepLink: "/fixture", typeLabel: sourceType, ariaLabel: id };
}
const keep = async (rows: PersonalProgrammeItem[]) => rows;

beforeEach(() => {
  vi.resetAllMocks();
  mock.brand.mockResolvedValue(branding);
  mock.actor.mockResolvedValue(actor);
  mock.enrich.mockImplementation((rows: PersonalProgrammeItem[]) => rows.map(row => ({ ...row, title: branding.displayName })));
  mock.meeting.mockImplementation(keep);
  mock.training.mockImplementation(keep);
  mock.match.mockImplementation(keep);
  mock.tournament.mockImplementation(keep);
});

describe("OA14 cached programme source authorization", () => {
  it("starts all four authorization reads without waiting for another source and restores input order", async () => {
    const m = row("MEETING", "meeting:1"), t = row("TRAINING", "training-session:1"),
      a = row("MATCH", "event:1"), b = row("TOURNAMENT", "event:2"), other = row("EVENT", "event:3");
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    for (const reader of [mock.meeting, mock.training, mock.match, mock.tournament]) {
      reader.mockImplementation(async (rows: PersonalProgrammeItem[]) => {
        await blocked;
        return rows;
      });
    }
    const pending = loadLiveDashboardProgrammeProjection([a, m, other, b, t], context, keys);
    try {
      await vi.waitFor(() => {
        expect(mock.meeting).toHaveBeenCalledWith([m], actor);
        expect(mock.training).toHaveBeenCalledWith([t], context, keys);
        expect(mock.match).toHaveBeenCalledWith([a], context, keys);
        expect(mock.tournament).toHaveBeenCalledWith([b], context, keys);
      });
      expect(mock.brand).toHaveBeenCalledOnce();
      expect(mock.actor).toHaveBeenCalledWith({ id: "user", roleKeys: [], permissionKeys: keys }, "alpha");
    } finally {
      release();
      await pending;
    }
    const result = await pending;
    expect(result.items).toEqual([a, { ...m, title: branding.displayName }, other, b, t]);
    expect(result.matchChanged).toBe(false);
    expect(m.title).toBe("meeting:1");
  });
  it("does not let shared ids or successful sources restore denied resource rows", async () => {
    const denied = row("MATCH", "event:duplicate"), allowed = row("TOURNAMENT", denied.id),
      meeting = row("MEETING", "meeting:secret"), training = row("TRAINING", "training-session:secret");
    mock.match.mockResolvedValue([]);
    mock.meeting.mockResolvedValue([]);
    mock.training.mockResolvedValue([]);
    const result = await loadLiveDashboardProgrammeProjection([denied, meeting, allowed, training], context, keys);
    expect(result).toEqual({ items: [allowed], matchChanged: true });
    expect(mock.enrich).toHaveBeenCalledWith([], branding);
  });
  it("skips completely absent sources and never changes other event kinds", async () => {
    const item = row("EVENT", "event:other");
    expect(await loadLiveDashboardProgrammeProjection([item], context, keys)).toEqual({
      items: [item], matchChanged: false,
    });
    for (const fn of Object.values(mock)) expect(fn).not.toHaveBeenCalled();
  });
  it.each(["meeting", "training", "match", "tournament"] as const)("rejects the whole read when %s scope is unavailable", async source => {
    mock[source].mockRejectedValue(new Error("Synthetic unavailable"));
    const rows = [row("MEETING", "meeting:1"), row("TRAINING", "training-session:1"),
      row("MATCH", "event:1"), row("TOURNAMENT", "event:2")];
    await expect(loadLiveDashboardProgrammeProjection(rows, context, keys)).rejects.toThrow("Synthetic unavailable");
  });
});
