// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  requireAnyPermission: vi.fn(),
  requireClubCommunicationSend: vi.fn(),
  getActiveTenant: vi.fn(),
  listClubCommunications: vi.fn(),
  listZielgruppenForManagement: vi.fn(),
  resolveClubCommunicationAuthorization: vi.fn(),
  getClubCommunicationById: vi.fn(),
  getCommunicationDeliveryAnalytics: vi.fn(),
  listCommunicationDeliveryDetail: vi.fn(),
  fetch: vi.fn(),
  resolvePlatformTemplateAuthorization: vi.fn(),
  listPlatformCommunicationTemplates: vi.fn(),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: mocks.requireAnyPermission,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: mocks.getActiveTenant,
}));
vi.mock("@/lib/communication/club/club-communication-service", () => ({
  listClubCommunications: mocks.listClubCommunications,
  getClubCommunicationById: mocks.getClubCommunicationById,
}));
vi.mock("@/lib/communication/club/club-communication-authorization", () => ({
  resolveClubCommunicationAuthorization: mocks.resolveClubCommunicationAuthorization,
  requireClubCommunicationSend: mocks.requireClubCommunicationSend,
}));
vi.mock("@/lib/communication/zielgruppen/management-service", () => ({
  listZielgruppenForManagement: mocks.listZielgruppenForManagement,
}));
vi.mock("@/lib/communication/templates/platform-template-authorization", () => ({
  resolvePlatformTemplateAuthorization: mocks.resolvePlatformTemplateAuthorization,
}));
vi.mock("@/lib/communication/templates/platform-template-service", () => ({
  listPlatformCommunicationTemplates: mocks.listPlatformCommunicationTemplates,
}));
vi.mock("@/lib/sponsoring/sponsor-authorization", () => ({
  resolveSponsorAudienceAuthorization: vi.fn().mockResolvedValue({ canViewSponsorData: false }),
}));
vi.mock("@/lib/communication/templates/template-management-service", () => ({
  templateKindAllowedForMitteilungComposer: (kind: string) =>
    kind === "ANNOUNCEMENT" || kind === "ALERT",
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/communication/analytics/communication-delivery-analytics-service", () => ({
  getCommunicationDeliveryAnalytics: mocks.getCommunicationDeliveryAnalytics,
  listCommunicationDeliveryDetail: mocks.listCommunicationDeliveryDetail,
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import ClubMitteilungenPage from "../mitteilungen/page";
import NewMitteilungPage from "../mitteilungen/new/page";
import MitteilungDetailPage from "../mitteilungen/[id]/page";
import ClubCommunicationComposer from "@/components/admin/communication/club/ClubCommunicationComposer";
import CommunicationDeliveryAnalyticsPanel from "@/components/admin/communication/analytics/CommunicationDeliveryAnalyticsPanel";
import {
  CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS,
  CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS,
} from "@/lib/communication/club/route-access";
import {
  MITTEILUNG_SAFEGUARDING_NOTICE,
  resolveMitteilungDisplayStatus,
} from "@/lib/communication/club/mitteilungen-display";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const TENANT_ID = "tenant-mitteilungen-ux";

function readRelative(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

const sampleItem = {
  id: "comm-1",
  kind: "ANNOUNCEMENT" as const,
  status: "PUBLISHED",
  bodyText: "Training findet wie geplant statt.",
  subject: "Training Dienstag",
  acknowledgementRequired: false,
  publishedAt: "2026-09-20T10:00:00.000Z",
  createdAt: "2026-09-19T08:00:00.000Z",
  audienceSummary: "Ganzer Verein",
  senderPerson: { id: "p1", firstName: "Anna", lastName: "Admin", displayName: null },
  scheduleStatus: null,
  scheduledAt: null,
  deliverySnapshotCount: 42,
  audienceSpec: {
    composition: "UNION" as const,
    components: [{ structural: { wholeOrganisation: true } }],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAnyPermission.mockResolvedValue({
    user: { id: "user-1", activeTenantId: TENANT_ID },
  });
  mocks.requireClubCommunicationSend.mockResolvedValue(undefined);
  mocks.getActiveTenant.mockResolvedValue({
    id: TENANT_ID,
    key: "fc-test",
    timezone: "Europe/Zurich",
  });
  mocks.resolveClubCommunicationAuthorization.mockResolvedValue({
    canView: true,
    canSend: true,
    canViewEngagementDetail: true,
  });
  mocks.listClubCommunications.mockResolvedValue([]);
  mocks.listZielgruppenForManagement.mockResolvedValue([
    { id: "tg-1", name: "Aktive Mitglieder", status: "ACTIVE" },
  ]);
  mocks.resolvePlatformTemplateAuthorization.mockResolvedValue({ canView: true, canManage: false });
  mocks.listPlatformCommunicationTemplates.mockResolvedValue([]);
  mocks.getClubCommunicationById.mockResolvedValue(sampleItem);
  mocks.getCommunicationDeliveryAnalytics.mockResolvedValue({
    publication: { deliveryAnalyticsApplicable: true, scheduleStatus: null, scheduledAt: null },
    audience: {
      targetSubjectCount: 42,
      recipientSnapshotCount: 42,
      deliveryIdentityCount: 40,
    },
    channels: {
      inApp: { applicable: true, available: 42, unread: 10, read: 24, acknowledged: 8, responded: 3 },
      push: { applicable: false, deviceAttempts: 0, recipientIdentities: 0, outcomes: { pending: 0, processing: 0, sent: 0, failed: 0, skipped: 0 } },
      email: { applicable: true, pending: 0, processing: 0, sent: 38, failed: 0, skipped: 4 },
    },
    engagement: {
      inApp: { read: 24, unread: 10, acknowledged: 8, responded: 3 },
      acknowledgementRequired: false,
      typeSpecific: { pollResponseCount: null, pollOutstandingCount: null, requestClaimCount: null, requestOutstandingCount: null },
    },
    issues: {
      emailFailed: 0,
      emailSkipped: 4,
      pushFailed: 0,
      pushSkipped: 0,
      skipReasons: { preferenceDisabled: 2, consentRequired: 1, noEligibleDeliveryIdentity: 1 },
    },
    safeguarding: { guardianExpandedDeliveries: 5, guardianUnavailableExclusions: 0 },
    truthStatement: "Subjekte ≠ Zustell-Identitäten.",
  });
  mocks.listCommunicationDeliveryDetail.mockResolvedValue({ items: [] });
  global.fetch = mocks.fetch as unknown as typeof fetch;
  mocks.fetch.mockImplementation((url: RequestInfo | URL) => {
    const href = String(url);
    if (href.includes("/api/communication/email/senders/readiness")) {
      return Promise.resolve(
        new Response(JSON.stringify({ readiness: { ready: true }, senders: [] }), { status: 200 }),
      );
    }
    if (href.includes("/api/communication/email/readiness")) {
      return Promise.resolve(
        new Response(JSON.stringify({ readiness: { ready: true } }), { status: 200 }),
      );
    }
    if (href.includes("/api/communication/audience/capabilities")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            capabilities: {
              wholeOrganisation: true,
              orgUnits: true,
              teams: true,
              targetGroups: true,
              roles: true,
              persons: true,
            },
          }),
          { status: 200 },
        ),
      );
    }
    if (href.includes("/api/communication/audience/preview")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            candidates: 42,
            effective: 42,
            excluded: 0,
            scopeNotice: null,
            audienceSummary: "Zielgruppe Aktive Mitglieder",
            dynamicAudienceNotice: null,
            guardianDeliveryCount: null,
          }),
          { status: 200 },
        ),
      );
    }
    return Promise.resolve(new Response("{}", { status: 200 }));
  });
});

describe("SCE-COMM-UX-04 Mitteilungen redesign", () => {
  it("does not read message details after domain permission is revoked", async () => {
    mocks.resolveClubCommunicationAuthorization.mockResolvedValue({ canView: false, canSend: false });
    await expect(MitteilungDetailPage({ params: Promise.resolve({ id: "comm-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mocks.getClubCommunicationById).not.toHaveBeenCalled();
    expect(mocks.getCommunicationDeliveryAnalytics).not.toHaveBeenCalled();
  });

  it("legacy restricted audience cannot open generic notice editor",async()=>{
    mocks.getClubCommunicationById.mockResolvedValue({...sampleItem,status:"DRAFT",scheduleStatus:null,audienceReviewRequired:true});
    render(await MitteilungDetailPage({params:Promise.resolve({id:"comm-1"})}));
    expect(screen.getByText(/Diese Mitteilung bleibt schreibgeschützt/)).toBeInTheDocument();
    expect(screen.queryByText("Mitteilung bearbeiten")).not.toBeInTheDocument();
  });

  it("authorized overview renders COMM-UX-01 shell", async () => {
    render(await ClubMitteilungenPage({ searchParams: Promise.resolve({}) }));

    expect(mocks.requireAnyPermission).toHaveBeenCalledWith(CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS);
    expect(screen.getByRole("heading", { level: 1, name: "Versand" })).toBeInTheDocument();
    expect(
      screen.getByText(/Entwürfe, geplante und gesendete Vereinsinformationen/),
    ).toBeInTheDocument();
  });

  it("shows empty state and Neue Mitteilung for senders", async () => {
    render(await ClubMitteilungenPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Noch keine Nachrichten")).toBeInTheDocument();
    const create = screen.getByRole("link", { name: "Neue Nachricht" });
    expect(create).toHaveAttribute("href", "/dashboard/communication/mitteilungen/new");
    expect(screen.queryByRole("button", { name: "Neue Nachricht" })).not.toBeInTheDocument();
  });

  it("hides Neue Mitteilung without send permission on list toolbar", async () => {
    mocks.resolveClubCommunicationAuthorization.mockResolvedValue({ canView: true, canSend: false });
    mocks.listClubCommunications.mockResolvedValue([sampleItem]);
    render(await ClubMitteilungenPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole("button", { name: "Neue Nachricht" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Neue Nachricht" })).not.toBeInTheDocument();
  });

  it("maps lifecycle status to German product copy including Geplant", () => {
    expect(resolveMitteilungDisplayStatus({ status: "DRAFT" }).label).toBe("Entwurf");
    expect(resolveMitteilungDisplayStatus({ status: "PUBLISHED" }).label).toBe("Gesendet");
    expect(
      resolveMitteilungDisplayStatus({ status: "DRAFT", scheduleStatus: "SCHEDULED" }).label,
    ).toBe("Geplant");
  });

  it("renders list hierarchy with creator display name and delivery summary", async () => {
    mocks.listClubCommunications.mockResolvedValue([sampleItem]);
    render(await ClubMitteilungenPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByRole("link", { name: "Training Dienstag" }).length).toBeGreaterThan(0);
    expect(screen.getByText("Anna Admin")).toBeInTheDocument();
    expect(screen.getAllByText("42 Zustellungen")).toHaveLength(2);
    expect(screen.getAllByText("Gesendet").length).toBeGreaterThan(0);
  });

  it("new page requires send route permissions", async () => {
    render(await NewMitteilungPage());
    expect(mocks.requireAnyPermission).toHaveBeenCalledWith(CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS);
    expect(mocks.requireClubCommunicationSend).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Neue Nachricht" })).toBeInTheDocument();
  });

  it("composer exposes content, audience, channels, timing, and review sections", () => {
    render(
      <ClubCommunicationComposer
        targetGroups={[{ id: "tg-1", name: "Aktive Mitglieder", status: "ACTIVE" }]}
        tenantId="tenant-test"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Inhalt" })).toBeInTheDocument();
    expect(screen.getAllByText("Feld einfügen").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { level: 2, name: "Empfänger" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Kanäle" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Zeitpunkt" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Überprüfen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mitteilung senden" })).toBeInTheDocument();
    expect(screen.getByText(MITTEILUNG_SAFEGUARDING_NOTICE)).toBeInTheDocument();
    expect(screen.getByText("In-App")).toBeInTheDocument();
    expect(screen.getByText("Push")).toBeInTheDocument();
    expect(screen.getByText("E-Mail (wenn verfügbar)")).toBeInTheDocument();
  });

  it("refuses to apply a legacy sponsor template to an ordinary notice", async () => {
    mocks.fetch.mockImplementation(async (url: RequestInfo | URL) => Response.json(String(url).includes("/templates/")
      ? {template:{kind:"ANNOUNCEMENT",bodyText:"Fiktive Sponsorwerbung",orchestrationMetaJson:{purpose:"PARTNER_ADVERTISING"}}}
      : {}));
    render(<ClubCommunicationComposer targetGroups={[]} templateOptions={[{id:"legacy",name:"Alte Vorlage",kind:"ANNOUNCEMENT"}]}/>);
    fireEvent.change(screen.getByLabelText("Vorlage (optional)"),{target:{value:"legacy"}});
    fireEvent.click(screen.getByRole("button",{name:"Vorlage übernehmen"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("nur für Kampagnenentwürfe");
    expect(screen.queryByText("Fiktive Sponsorwerbung")).toBeNull();
  });

  it("composer supports saved Zielgruppen and preview API", async () => {
    render(
      <ClubCommunicationComposer
        targetGroups={[{ id: "tg-1", name: "Aktive Mitglieder", status: "ACTIVE" }]}
      />,
    );
    await vi.waitFor(() => {
      expect(mocks.fetch).toHaveBeenCalledWith(
        "/api/communication/audience/preview",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("requires review confirmation before send", async () => {
    render(
      <ClubCommunicationComposer
        targetGroups={[{ id: "tg-1", name: "Aktive Mitglieder", status: "ACTIVE" }]}
        initialPurpose="CLUB_INFORMATION"
        initialAudienceSpec={{
          composition: "UNION",
          components: [{ explicit: { includePersonIds: ["p-review"] } }],
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Nachricht"), { target: { value: "Hallo Verein" } });
    const send = screen.getByRole("button", { name: "Mitteilung senden" });
    await vi.waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Zusammenfassung/);
    expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes("/api/communication/club"))).toBe(false);
  });

  it("detail page shows overview, content, and analytics without email-open fiction", async () => {
    render(await MitteilungDetailPage({ params: Promise.resolve({ id: "comm-1" }) }));
    expect(screen.getByRole("heading", { level: 1, name: "Training Dienstag" })).toBeInTheDocument();
    expect(screen.getByText("Anna Admin")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Zustellung & Reaktionen" })).toBeInTheDocument();
    expect(screen.queryByText(/E-Mail.*Gelesen/i)).not.toBeInTheDocument();
    expect(screen.getByText(/keine Öffnungs- oder Lese-Analytics/i)).toBeInTheDocument();
  });

  it("gates recipient detail table on engagement permission", async () => {
    mocks.resolveClubCommunicationAuthorization.mockResolvedValue({
      canView: true,
      canSend: true,
      canViewEngagementDetail: false,
    });
    render(await MitteilungDetailPage({ params: Promise.resolve({ id: "comm-1" }) }));
    expect(mocks.listCommunicationDeliveryDetail).not.toHaveBeenCalled();
  });

  it("uses bounded list retrieval in service call", async () => {
    await ClubMitteilungenPage({ searchParams: Promise.resolve({ q: "Training", status: "PUBLISHED" }) });
    expect(mocks.listClubCommunications).toHaveBeenCalledWith(
      expect.objectContaining({
        search: "Training",
        status: "PUBLISHED",
      }),
    );
  });

  it("retains COMM-UX-01 shell on list route", () => {
    const source = readRelative("app/(admin)/dashboard/communication/mitteilungen/page.tsx");
    expect(source).toMatch(/SceWorkspaceChrome|ListPagePattern|DetailPagePattern|FormPagePattern/);
    expect(source).toContain("CommunicationContentSurface");
  });

  it("does not alter communication hub surface", () => {
    const hub = readRelative("app/(admin)/dashboard/communication/page.tsx");
    expect(hub).toContain("CommunicationHubView");
    const inbox = readRelative("app/(admin)/dashboard/communication/inbox/page.tsx");
    expect(inbox).toContain("CommunicationInboxWorkspace");
  });

  it("documents UX-04 boundaries", () => {
    const doc = readRelative("docs/communication/SCE-COMM-UX-04-MITTEILUNGEN.md");
    expect(doc).toContain("Product purpose");
    expect(doc).toContain("COMM-19");
  });

  it("analytics panel maps skip reasons constructively", () => {
    render(
      <CommunicationDeliveryAnalyticsPanel
        analytics={{
          communicationId: "comm-test",
          publication: { communicationStatus: "PUBLISHED", publishedAt: "2026-09-20T10:00:00Z", deliveryAnalyticsApplicable: true, scheduleStatus: null, scheduledAt: null },
          audience: { targetSubjectCount: 1, recipientSnapshotCount: 1, deliveryIdentityCount: 1 },
          channels: {
            inApp: { applicable: true, available: 1, unread: 0, read: 1, acknowledged: 0, responded: 0 },
            push: { applicable: false, deviceAttempts: 0, recipientIdentities: 0, outcomes: { pending: 0, processing: 0, sent: 0, failed: 0, skipped: 0 } },
            email: { applicable: false, pending: 0, processing: 0, sent: 0, failed: 0, skipped: 2, openOrReadTracking: false, skipReasons: { preferenceDisabled: 1, consentRequired: 1, channelUnavailable: 0, missingOrInvalidEmail: 0, other: 0 } },
          },
          engagement: {
            inApp: { read: 1, unread: 0, acknowledged: 0, responded: 0 },
            acknowledgementRequired: false,
            typeSpecific: { pollResponseCount: null, pollOutstandingCount: null, requestClaimCount: null, requestOutstandingCount: null },
          },
          issues: {
            emailFailed: 0,
            emailSkipped: 2,
            pushFailed: 0,
            pushSkipped: 0,
            skipReasons: { preferenceDisabled: 1, consentRequired: 1, channelUnavailable: 0, missingOrInvalidEmail: 0, other: 0 },
          },
          safeguarding: { youthSubjectSnapshots: 1, guardianExpandedDeliveries: 1, guardianUnavailableExclusions: 0 },
          truthStatement: "Delivery analytics report evidence, not assumptions.",
        }}
      />,
    );
    expect(screen.getByText(/Präferenz deaktiviert/)).toBeInTheDocument();
    expect(screen.getByText(/Jugendschutz/)).toBeInTheDocument();
  });

  it("keeps the same detail link in cards below xl and the wide table", async () => {
    mocks.listClubCommunications.mockResolvedValue([sampleItem]);
    render(await ClubMitteilungenPage({ searchParams: Promise.resolve({}) }));
    const links = screen.getAllByRole("link", { name: "Training Dienstag" });
    const tableLink = links.find(link => link.closest("table"));
    const cardLink = links.find(link => link.closest("ul"));
    const href = `/dashboard/communication/mitteilungen/${sampleItem.id}`;
    expect(tableLink).toHaveAttribute("href", href);
    expect(cardLink).toHaveAttribute("href", href);
    expect(tableLink?.closest("table")?.parentElement).toHaveClass("hidden", "overflow-x-auto", "xl:block");
    expect(cardLink?.closest("ul")).toHaveClass("xl:hidden");
  });

  it("send route permissions align with canonical club send keys", () => {
    expect(CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS).toContain(PERMISSIONS.COMMUNICATION_CLUB_SEND);
  });
});
