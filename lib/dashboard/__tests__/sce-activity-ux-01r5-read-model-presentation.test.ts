import { describe, expect, it, vi, beforeEach } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION } from "@/lib/dashboard/read-model/constants";
import {
  buildTrainingActivityPresentation,
  buildTournamentActivityPresentation,
} from "@/lib/sporting-activity-presentation/builders";
import {
  encodePersonalDashboardReadModelPayload,
  parsePersonalDashboardReadModelPayload,
} from "@/lib/dashboard/read-model/payload-codec";
import { personalDashboardPayloadNeedsPresentationRefresh } from "@/lib/dashboard/read-model/read";
import { personalScopeFingerprint } from "@/lib/dashboard/read-model/personal-scope-fingerprint";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import { resolveSceMeetingPresentationFromProgramme } from "@/lib/sporting-activity-presentation/canonical/adapters/meeting-programme";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";

const prismaMock = vi.hoisted(() => ({
  personalDashboardReadModel: {
    findUnique: vi.fn(),
  },
  tenant: {
    findUnique: vi.fn(),
  },
  trainingSession: { findMany: vi.fn() },
}));

const rebuildMock = vi.hoisted(() => vi.fn());
const scopeMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboard/personal-context", () => ({ resolvePersonalContext: scopeMock, resolvePersonalContextFresh: scopeMock }));
const currentScope: PersonalContext = { tenantId: "tenant-a", userId: "user-a", personId: "person-a",
  hasLinkedPerson: true, hasActiveTenantMembership: true, teams: [{ teamId: "team-a", teamName: "Synthetic", kinds: ["PLAYER"], teamSeasonIds: ["team-season-a"], assignmentFunctionKeys: [] }], orgUnits: [], assignments: [] };
const participationScope = { personIds: ["person-a"], rosterPairs: [] };
vi.mock("@/lib/dashboard/read-model/personal-participation-scope", () => ({
  loadLivePersonalParticipationScope: vi.fn().mockResolvedValue({ personIds: ["person-a"], rosterPairs: [] }),
}));
const fingerprint = personalScopeFingerprint(currentScope, [PERMISSIONS.TRAININGS_VIEW], participationScope);

vi.mock("@/lib/db/prisma", () => ({
  prisma: prismaMock,
}));

vi.mock("@/lib/server/request-cache", () => ({
  getTenantClubCrestUrlCached: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/dashboard/read-model/rebuild", () => ({
  rebuildPersonalDashboardReadModel: rebuildMock,
}));

vi.mock("@/lib/dashboard/read-model/invalidate", () => ({
  schedulePersonalDashboardReadModelRebuild: vi.fn(),
}));

describe("SCE-ACTIVITY-UX-01R5 — personal dashboard presentation refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    scopeMock.mockResolvedValue(currentScope);
    prismaMock.tenant.findUnique.mockResolvedValue({ name: "FC Allschwil" });
    prismaMock.trainingSession.findMany.mockResolvedValue([{ id: "1", teamSeasonId: "team-season-a", trainingSeriesId: "series-a",
      teamSeason: { teamId: "team-a", team: { orgUnitId: null } }, trainingSeries: { teamSeasonId: "team-season-a" } }]);
  });

  it("detects cached meeting rows missing tenant club branding", () => {
    const cachedMeeting = {
      v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      scopeHints: {
        participationNavCapable: true,
        requirementRecipientCapable: false,
        hasLinkedPerson: true,
        hasActiveTenantMembership: true,
      },
      programme: {
        supported: true,
        items: [
          {
            id: "meeting:m-1",
            sourceType: "MEETING" as const,
            startsAt: new Date("2026-11-17T18:00:00.000Z"),
            title: "Vorstandssitzung",
            deepLink: "/vereinsleitung/meetings/m-1",
            typeLabel: "Sitzung",
            ariaLabel: "Sitzung",
            canonicalPresentation: resolveSceMeetingPresentationFromProgramme({
              meetingId: "m-1", slug: "m-1", title: "Vorstandssitzung", meetingDate: new Date("2026-11-17T18:00:00.000Z"),
            }),
          },
        ],
      },
      personalWork: {
        attentionItems: [],
        attentionTotalCount: 0,
        viewAllHref: null,
        operationalSourcesDegraded: false,
        taskCount: 0,
        taskPreview: [],
      },
    };

    expect(personalDashboardPayloadNeedsPresentationRefresh(cachedMeeting)).toBe(true);
  });

  it("detects cached meeting rows with legacy English typeLabel", () => {
    const cachedMeeting = {
      v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      scopeHints: {
        participationNavCapable: true,
        requirementRecipientCapable: false,
        hasLinkedPerson: true,
        hasActiveTenantMembership: true,
      },
      programme: {
        supported: true,
        items: [
          {
            id: "meeting:m-1",
            sourceType: "MEETING" as const,
            startsAt: new Date("2026-11-17T18:00:00.000Z"),
            title: "Vorstandssitzung",
            deepLink: "/vereinsleitung/meetings/m-1",
            typeLabel: "Meeting",
            ariaLabel: "Meeting",
            canonicalPresentation: {
              ...resolveSceMeetingPresentationFromProgramme({
                meetingId: "m-1", slug: "m-1", title: "Vorstandssitzung", meetingDate: new Date("2026-11-17T18:00:00.000Z"),
                tenantClub: buildClubIdentity({ displayName: "Synthetic", logoUrl: null }),
              }), typeLabel: "Meeting",
            },
          },
        ],
      },
      personalWork: {
        attentionItems: [],
        attentionTotalCount: 0,
        viewAllHref: null,
        operationalSourcesDegraded: false,
        taskCount: 0,
        taskPreview: [],
      },
    };

    expect(personalDashboardPayloadNeedsPresentationRefresh(cachedMeeting)).toBe(true);
  });

  it("detects legacy payloads missing activityPresentation", () => {
    const legacy = {
      v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      scopeHints: {
        participationNavCapable: true,
        requirementRecipientCapable: false,
        hasLinkedPerson: true,
        hasActiveTenantMembership: true,
      },
      programme: {
        supported: true,
        items: [
          {
            id: "training:1",
            sourceType: "TRAINING" as const,
            startsAt: new Date("2026-10-05T15:00:00.000Z"),
            title: "Junioren F2 Training",
            deepLink: "/training/1",
            typeLabel: "Training",
            ariaLabel: "Training",
          },
        ],
      },
      personalWork: {
        attentionItems: [],
        attentionTotalCount: 0,
        viewAllHref: null,
        operationalSourcesDegraded: false,
        taskCount: 0,
        taskPreview: [],
      },
    };

    const decodedLegacy = parsePersonalDashboardReadModelPayload({ ...encodePersonalDashboardReadModelPayload(legacy), v: 1 });
    expect(decodedLegacy).not.toBeNull();
    expect(personalDashboardPayloadNeedsPresentationRefresh(decodedLegacy!)).toBe(true);
  });

  it("synchronously rebuilds when stored payload lacks activityPresentation", async () => {
    const { readPersonalDashboardProjection } = await import(
      "@/lib/dashboard/read-model/read"
    );

    const oldPresentationPayload = {
      v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      scopeHints: {
        participationNavCapable: true,
        requirementRecipientCapable: false,
        hasLinkedPerson: true,
        hasActiveTenantMembership: true,
        currentScopeFingerprint: fingerprint,
      },
      programme: {
        supported: true,
        items: [
          {
            id: "training:1",
            sourceType: "TRAINING" as const,
            startsAt: new Date("2026-10-05T15:00:00.000Z"),
            title: "Junioren F2 Training",
            deepLink: "/training/1",
            typeLabel: "Training",
            ariaLabel: "Training",
          },
        ],
      },
      personalWork: {
        attentionItems: [],
        attentionTotalCount: 0,
        viewAllHref: null,
        operationalSourcesDegraded: false,
        taskCount: 0,
        taskPreview: [],
      },
    };

    const activityPresentation = buildTrainingActivityPresentation({
      resourceKey: "training-session:1",
      title: "Junioren F2 Training",
      typeLabel: "Training",
      clubName: "FC Allschwil",
      startAt: new Date("2026-10-05T15:00:00.000Z"),
      facilityName: "Im Brüel",
    });

    const refreshedPayload = {
      ...oldPresentationPayload,
      v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      programme: {
        supported: true,
        items: [
          {
            ...oldPresentationPayload.programme.items[0],
            id: "training-session:1", programmeScopeTeamId: "team-a",
            activityPresentation,
          },
        ],
      },
    };

    const encodedLegacy = encodePersonalDashboardReadModelPayload(oldPresentationPayload);
    const encodedRefreshed = encodePersonalDashboardReadModelPayload(refreshedPayload);

    prismaMock.personalDashboardReadModel.findUnique
      .mockResolvedValueOnce({
        tenantId: "tenant-a",
        userId: "user-a",
        updatedAt: new Date(),
        payloadJson: encodedLegacy,
      })
      .mockResolvedValueOnce({
        tenantId: "tenant-a",
        userId: "user-a",
        updatedAt: new Date(),
        payloadJson: encodedRefreshed,
      });

    rebuildMock.mockResolvedValue({ id: "rm-1", rebuilt: true });

    const result = await readPersonalDashboardProjection({
      tenantId: "tenant-a",
      userId: "user-a",
      permissionKeys: [PERMISSIONS.TRAININGS_VIEW],
      fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" },
    });

    expect(rebuildMock).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("hit");
    if (result.status === "hit" || result.status === "stale") {
      expect(result.data.programmeItems[0]?.activityPresentation?.location.hostOrOrganiser).toBe(
        "FC Allschwil",
      );
      expect(result.data.programmeItems[0]?.activityPresentation?.location.venueName).toBe(
        "Im Brüel",
      );
    }
  });

  it("payload codec round-trips activityPresentation for programme rows", () => {
    const activityPresentation = buildTournamentActivityPresentation({
      resourceKey: "event:t1",
      title: "PlayMore Turnier",
      typeLabel: "Turnier",
      organiserName: "FC Arisdorf",
      homeAway: "AWAY",
      location: "Gemeindesportplatz",
      startAt: new Date("2026-10-10T07:30:00.000Z"),
    });

    const payload = {
      v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      scopeHints: {
        participationNavCapable: true,
        requirementRecipientCapable: false,
        hasLinkedPerson: true,
        hasActiveTenantMembership: true,
      },
      programme: {
        supported: true,
        items: [
          {
            id: "event:t1",
            sourceType: "TOURNAMENT" as const,
            startsAt: new Date("2026-10-10T07:30:00.000Z"),
            title: "PlayMore Turnier",
            deepLink: "/turniere/t1",
            typeLabel: "Turnier",
            ariaLabel: "Turnier",
            activityPresentation,
          },
        ],
      },
      personalWork: {
        attentionItems: [],
        attentionTotalCount: 0,
        viewAllHref: null,
        operationalSourcesDegraded: false,
        taskCount: 0,
        taskPreview: [],
      },
    };

    const parsed = parsePersonalDashboardReadModelPayload(
      encodePersonalDashboardReadModelPayload(payload),
    );
    const item = parsed?.programme.items[0];
    expect(item?.activityPresentation?.location.hostOrOrganiser).toBe("FC Arisdorf");
    expect(item?.activityPresentation?.location.venueName).toBe("Gemeindesportplatz");
    expect(item?.activityPresentation?.context?.organiser).toBe("FC Arisdorf");
  });
});
