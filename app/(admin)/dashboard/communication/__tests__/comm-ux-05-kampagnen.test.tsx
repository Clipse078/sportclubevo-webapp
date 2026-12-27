// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  requireAnyPermission: vi.fn(),
  getActiveTenant: vi.fn(),
  listCampaigns: vi.fn(),
  resolveCampaignAuthorization: vi.fn(),
  requireCampaignSend: vi.fn(),
  getCampaignById: vi.fn(),
  getCommunicationDeliveryAnalytics: vi.fn(),
  listCommunicationDeliveryDetail: vi.fn(),
  listZielgruppenForManagement: vi.fn(),
  resolvePlatformTemplateAuthorization: vi.fn(),
  listPlatformCommunicationTemplates: vi.fn(),
  resolveSponsorAudienceAuthorization: vi.fn(),
  prismaSponsorFindMany: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: mocks.requireAnyPermission,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: mocks.getActiveTenant,
}));
vi.mock("@/lib/communication/campaign/campaign-service", () => ({
  listCampaigns: mocks.listCampaigns,
  getCampaignById: mocks.getCampaignById,
}));
vi.mock("@/lib/communication/campaign/campaign-authorization", () => ({
  resolveCampaignAuthorization: mocks.resolveCampaignAuthorization,
  requireCampaignSend: mocks.requireCampaignSend,
}));
vi.mock("@/lib/communication/analytics/communication-delivery-analytics-service", () => ({
  getCommunicationDeliveryAnalytics: mocks.getCommunicationDeliveryAnalytics,
  listCommunicationDeliveryDetail: mocks.listCommunicationDeliveryDetail,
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
  resolveSponsorAudienceAuthorization: mocks.resolveSponsorAudienceAuthorization,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    sponsorOrganisation: { findMany: mocks.prismaSponsorFindMany },
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import CampaignListPage from "../kampagnen/page";
import NewCampaignPage from "../kampagnen/new/page";
import CampaignDetailPage from "../kampagnen/[id]/page";
import CampaignComposer from "@/components/admin/communication/campaign/CampaignComposer";
import CommunicationDeliveryAnalyticsPanel from "@/components/admin/communication/analytics/CommunicationDeliveryAnalyticsPanel";
import {
  CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS,
  CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS,
} from "@/lib/communication/club/route-access";
import {
  KAMPAGNE_PREFERENCES_NOTICE,
  KAMPAGNE_SAFEGUARDING_NOTICE,
  KAMPAGNE_SPONSOR_COMMERCIAL_NOTICE,
  resolveKampagnenDisplayStatus,
} from "@/lib/communication/campaign/kampagnen-display";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const TENANT_ID = "tenant-kampagnen-ux";

function readRelative(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

const sampleCampaign = {
  id: "camp-1",
  internalName: "Frühjahr 2026",
  status: "PUBLISHED",
  subject: "Mitgliederinfo Frühjahr",
  bodyText: "Liebe Mitglieder, …",
  audienceSummary: "Ganzer Verein",
  authorPerson: { id: "p1", firstName: "Anna", lastName: "Admin" },
  createdAt: "2026-09-19T08:00:00.000Z",
  updatedAt: "2026-09-20T10:00:00.000Z",
  publishedAt: "2026-09-20T10:00:00.000Z",
  recipientCount: 120,
  deliverySnapshotCount: 120,
  scheduleStatus: null,
  scheduledAt: null,
  channelSummary: "In-App, Push, E-Mail",
  createdByUserId: "user-1",
  audienceSpec: {
    composition: "UNION" as const,
    components: [{ structural: { wholeOrganisation: true } }],
  },
  orchestration: {
    schemaVersion: 1 as const,
    channels: { inApp: true, push: true, email: true },
    scheduling: { mode: "IMMEDIATE" as const, scheduledAt: null },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAnyPermission.mockResolvedValue({
    user: { id: "user-1", activeTenantId: TENANT_ID },
  });
  mocks.requireCampaignSend.mockResolvedValue(undefined);
  mocks.getActiveTenant.mockResolvedValue({
    id: TENANT_ID,
    key: "fc-test",
    timezone: "Europe/Zurich",
  });
  mocks.resolveCampaignAuthorization.mockResolvedValue({
    canView: true,
    canSend: true,
    canViewEngagementDetail: true,
  });
  mocks.listCampaigns.mockResolvedValue([]);
  mocks.listZielgruppenForManagement.mockResolvedValue([
    { id: "tg-1", name: "Trainer Junioren", status: "ACTIVE" },
  ]);
  mocks.getCampaignById.mockResolvedValue(sampleCampaign);
  mocks.getCommunicationDeliveryAnalytics.mockResolvedValue({
    publication: { deliveryAnalyticsApplicable: true, scheduleStatus: null, scheduledAt: null },
    audience: {
      targetSubjectCount: 120,
      recipientSnapshotCount: 120,
      deliveryIdentityCount: 115,
    },
    channels: {
      inApp: { applicable: true, available: 120, unread: 40, read: 70, acknowledged: 10, responded: 2 },
      push: { applicable: true, deviceAttempts: 80, recipientIdentities: 75, outcomes: { pending: 0, processing: 0, sent: 70, failed: 2, skipped: 8 } },
      email: { applicable: true, pending: 0, processing: 0, sent: 100, failed: 3, skipped: 5 },
    },
    engagement: {
      inApp: { read: 70, unread: 40, acknowledged: 10, responded: 2 },
      acknowledgementRequired: false,
      typeSpecific: { pollResponseCount: null, pollOutstandingCount: null, requestClaimCount: null, requestOutstandingCount: null },
    },
    issues: {
      emailFailed: 3,
      emailSkipped: 5,
      pushFailed: 2,
      pushSkipped: 8,
      skipReasons: { preferenceDisabled: 4, consentRequired: 2, noEligibleDeliveryIdentity: 1 },
    },
    safeguarding: { guardianExpandedDeliveries: 6, guardianUnavailableExclusions: 0 },
    truthStatement: "Subjekte ≠ Zustell-Identitäten.",
  });
  mocks.listCommunicationDeliveryDetail.mockResolvedValue({ items: [] });
  mocks.resolvePlatformTemplateAuthorization.mockResolvedValue({ canView: true, canManage: true });
  mocks.listPlatformCommunicationTemplates.mockResolvedValue([
    { id: "tpl-1", name: "Standard Kampagne", kind: "CAMPAIGN", status: "ACTIVE" },
  ]);
  mocks.resolveSponsorAudienceAuthorization.mockResolvedValue({ canViewSponsorData: true, canSelectSponsorAudience: true });
  mocks.prismaSponsorFindMany.mockResolvedValue([]);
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
            candidates: 5,
            effective: 5,
            excluded: 0,
            scopeNotice: null,
            audienceSummary: "Gesamter Verein.",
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

describe("SCE-COMM-UX-05 Kampagnen workspace", () => {
  it("does not read campaign details after domain permission is revoked", async () => {
    mocks.resolveCampaignAuthorization.mockResolvedValue({ canView: false, canSend: false });
    await expect(CampaignDetailPage({ params: Promise.resolve({ id: "camp-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mocks.getCampaignById).not.toHaveBeenCalled();
    expect(mocks.getCommunicationDeliveryAnalytics).not.toHaveBeenCalled();
  });

  it("overview renders workspace header and description", async () => {
    render(await CampaignListPage({ searchParams: Promise.resolve({}) }));
    expect(mocks.requireAnyPermission).toHaveBeenCalledWith(CLUB_COMMUNICATION_VIEW_ROUTE_PERMISSIONS);
    expect(screen.getByRole("heading", { level: 1, name: "Kampagnen" })).toBeInTheDocument();
    expect(screen.getByText(/Geplante organisationsweite Kommunikation/)).toBeInTheDocument();
  });

  it("empty state offers Neue Kampagne for senders", async () => {
    render(await CampaignListPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Noch keine Kampagnen")).toBeInTheDocument();
    const create = screen.getByRole("button", { name: "Neue Kampagne" });
    expect(create).toHaveAttribute("data-sce-create-flow", "modal");
    fireEvent.click(create);
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("hides Neue Kampagne without send permission", async () => {
    mocks.resolveCampaignAuthorization.mockResolvedValue({ canView: true, canSend: false });
    mocks.listCampaigns.mockResolvedValue([sampleCampaign]);
    render(await CampaignListPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole("button", { name: "Neue Kampagne" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Neue Kampagne" })).not.toBeInTheDocument();
  });

  it("maps lifecycle labels including Geplant and Bereit", () => {
    expect(resolveKampagnenDisplayStatus({ status: "DRAFT" }).label).toBe("Entwurf");
    expect(resolveKampagnenDisplayStatus({ status: "READY" }).label).toBe("Bereit");
    expect(resolveKampagnenDisplayStatus({ status: "PUBLISHED" }).label).toBe("Veröffentlicht");
    expect(
      resolveKampagnenDisplayStatus({ status: "DRAFT", scheduleStatus: "SCHEDULED" }).label,
    ).toBe("Geplant");
    expect(
      resolveKampagnenDisplayStatus({ status: "READY", scheduleStatus: "PROCESSING" }).label,
    ).toBe("Wird versendet");
  });

  it("list shows channels, creator, and delivery summary", async () => {
    mocks.listCampaigns.mockResolvedValue([sampleCampaign]);
    render(await CampaignListPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByRole("link", { name: "Mitgliederinfo Frühjahr" }).length).toBeGreaterThan(0);
    expect(screen.getByText("Anna Admin")).toBeInTheDocument();
    expect(screen.getAllByText("120 Zustellungen")).toHaveLength(2);
    expect(screen.getByText("In-App, Push, E-Mail")).toBeInTheDocument();
  });

  it("passes search and status filters to listCampaigns", async () => {
    await CampaignListPage({
      searchParams: Promise.resolve({ q: "Frühjahr", status: "PUBLISHED", mine: "1" }),
    });
    expect(mocks.listCampaigns).toHaveBeenCalledWith(
      expect.objectContaining({
        search: "Frühjahr",
        status: "PUBLISHED",
        createdByUserId: "user-1",
      }),
    );
  });

  it("shows filtered empty state", async () => {
    mocks.listCampaigns.mockResolvedValue([]);
    render(await CampaignListPage({ searchParams: Promise.resolve({ q: "xyz" }) }));
    expect(screen.getByText("Keine Kampagnen gefunden")).toBeInTheDocument();
  });

  it("new page requires send permissions", async () => {
    render(await NewCampaignPage({ searchParams: Promise.resolve({}) }));
    expect(mocks.requireAnyPermission).toHaveBeenCalledWith(CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS);
    expect(mocks.requireCampaignSend).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Neue Kampagne" })).toBeInTheDocument();
  });


  it("does not query sponsor contacts or allow partner advertising with only campaign access", async () => {
    mocks.resolveSponsorAudienceAuthorization.mockResolvedValue({ canViewSponsorData: false, canSelectSponsorAudience: false });
    render(await NewCampaignPage({ searchParams: Promise.resolve({}) }));
    expect(mocks.prismaSponsorFindMany).not.toHaveBeenCalled();
    expect(screen.getByRole("option", { name: "Partnerwerbung" })).toBeDisabled();
    expect(screen.queryByRole("radio", { name: "Sponsoren / Partner" })).toBeNull();
  });

  it("rejects a foreign or nonexistent direct sponsor preselection instead of defaulting to the whole club", async () => {
    await expect(NewCampaignPage({ searchParams: Promise.resolve({ sponsorOrganisationId: "foreign" }) })).rejects.toThrow("NOT_FOUND");
    expect(mocks.prismaSponsorFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: TENANT_ID, status: "ACTIVE", id: { in: ["foreign"] } },
      select: expect.objectContaining({ contacts: expect.objectContaining({ where: { tenantId: TENANT_ID, isActive: true } }) }),
    }));
  });

  it("rejects a direct contact not belonging to the selected active sponsor", async () => {
    mocks.prismaSponsorFindMany.mockResolvedValue([{ id: "a", name: "Fiktiv", contacts: [] }]);
    await expect(NewCampaignPage({ searchParams: Promise.resolve({ sponsorOrganisationId: "a", sponsorContactId: "foreign" }) })).rejects.toThrow("NOT_FOUND");
  });

  it("opens a contact-only sponsor link without widening it to the entire sponsor organisation", async () => {
    mocks.prismaSponsorFindMany.mockResolvedValue([{ id: "a", name: "Fiktiv", contacts: [{ id: "c", firstName: "Fiktiver", lastName: "Kontakt", isPrimary: true }] }]);
    render(await NewCampaignPage({ searchParams: Promise.resolve({ sponsorOrganisationId: "a", sponsorContactId: "c" }) }));
    expect(screen.getByText("Direkt · Fiktiver Kontakt")).toBeInTheDocument();
    expect(screen.queryByText(/Organisationen · Fiktiv/)).toBeNull();
  });

  it("disables draft saving if the selected sponsor's rights were removed", () => {
    render(<CampaignComposer targetGroups={[]} initialAudienceMode="SPONSORS" canPlanSponsorCampaign={false} />);
    expect(screen.getByRole("button", {name:"Entwurf speichern"})).toBeDisabled();
    expect(screen.queryByRole("button", {name:"Jetzt veröffentlichen"})).toBeNull();
  });

  it("does not overwrite a compound legacy sponsor audience with a simple selection", () => {
    render(<CampaignComposer targetGroups={[]} canPlanSponsorCampaign campaignId="legacy" initialAudienceSpec={{
      composition:"UNION",components:[{sponsor:{sponsorOrganisationIds:["a"]}},{structural:{wholeOrganisation:true}}]
    }} />);
    expect(screen.getByRole("button",{name:"Entwurf speichern"})).toBeDisabled();
    expect(screen.queryByRole("button",{name:"Jetzt veröffentlichen"})).toBeNull();
  });

  it("does not downgrade partner advertising to a publishable draft through template application", async () => {
    mocks.fetch.mockImplementation(async () => Response.json({template:{kind:"CAMPAIGN",bodyText:"Fiktiv"}}));
    render(<CampaignComposer targetGroups={[]} canPlanSponsorCampaign campaignId="draft" templateOptions={[{id:"t",name:"Info"}]}
      initialOrchestration={{schemaVersion:1,channels:{email:true,inApp:true,push:true},scheduling:{mode:"IMMEDIATE",scheduledAt:null},purpose:"PARTNER_ADVERTISING"}}/>);
    expect(screen.getByLabelText("Zweck")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Vorlage (optional)"), {target:{value:"t"}});
    fireEvent.click(screen.getByRole("button",{name:"Vorlage übernehmen"}));
    expect(await screen.findByRole("alert")).toHaveTextContent("separaten Entwurf");
    expect(screen.queryByRole("button",{name:"Jetzt veröffentlichen"})).toBeNull();
  });
  it("composer exposes sequential sections and publish actions", () => {
    render(
      <CampaignComposer
        targetGroups={[{ id: "tg-1", name: "Trainer Junioren", status: "ACTIVE" }]}
        templateOptions={[{ id: "tpl-1", name: "Standard Kampagne" }]}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Inhalt" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Empfänger" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Kanäle" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Zeitpunkt" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Überprüfen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Jetzt veröffentlichen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Entwurf speichern" })).toBeInTheDocument();
    expect(screen.getByText(KAMPAGNE_PREFERENCES_NOTICE)).toBeInTheDocument();
    expect(screen.getByText(KAMPAGNE_SAFEGUARDING_NOTICE)).toBeInTheDocument();
  });

  it("text-only template clears previously chosen whole-club audience", async () => {
    mocks.fetch.mockImplementation(async (url: RequestInfo | URL) =>
      new Response(JSON.stringify(String(url).includes("/templates/")
        ? { template: { kind: "CAMPAIGN", subject: "Textvorlage", bodyText: "Fiktiver Inhalt", audienceSpecJson: null } }
        : {}), { status: 200 }));
    render(<CampaignComposer targetGroups={[]} templateOptions={[{ id: "text", name: "Text" }]}
      initialAudienceSpec={{ composition: "UNION", components: [{ structural: { wholeOrganisation: true } }] }} />);
    fireEvent.change(screen.getByLabelText("Vorlage (optional)"), { target: { value: "text" } });
    fireEvent.click(screen.getByRole("button", { name: "Vorlage übernehmen" }));
    await vi.waitFor(() => expect(screen.getAllByText("Keine Empfänger ausgewählt").length).toBeGreaterThan(0));
  });

  it("composer supports audience preview via shared audience preview API", async () => {
    render(
      <CampaignComposer
        targetGroups={[{ id: "tg-1", name: "Trainer Junioren", status: "ACTIVE" }]}
        initialAudienceSpec={{ composition: "UNION", components: [{ explicit: { includePersonIds: ["p-review"] } }] }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Zweck"), { target: { value: "CLUB_INFORMATION" } });
    await vi.waitFor(() => {
      expect(mocks.fetch).toHaveBeenCalledWith(
        "/api/communication/audience/preview",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("shows sponsor commercial notice in sponsor audience mode", () => {
    render(
      <CampaignComposer
        targetGroups={[]}
        canPlanSponsorCampaign sponsorOrganisations={[
          {
            id: "s1",
            name: "Hauptsponsor AG",
            contacts: [{ id: "c1", displayName: "Max Sponsor", isPrimary: true }],
          },
        ]}
        initialAudienceMode="SPONSORS"
      />,
    );
    expect(screen.getByText(KAMPAGNE_SPONSOR_COMMERCIAL_NOTICE)).toBeInTheDocument();
  });

  it("requires review confirmation before publish", async () => {
    render(
      <CampaignComposer
        targetGroups={[{ id: "tg-1", name: "Trainer Junioren", status: "ACTIVE" }]}
        initialAudienceSpec={{
          composition: "UNION",
          components: [{ explicit: { includePersonIds: ["p-review"] } }],
        }}
      />,
    );
    fireEvent.change(screen.getByLabelText("Zweck"), { target: { value: "CLUB_INFORMATION" } });
    fireEvent.change(screen.getByLabelText("Nachricht"), { target: { value: "Hallo Verein" } });
    fireEvent.change(screen.getByLabelText("Interner Name"), { target: { value: "Test Kampagne" } });
    const publish = screen.getByRole("button", { name: "Jetzt veröffentlichen" });
    await vi.waitFor(() => expect(publish).toBeEnabled());
    fireEvent.click(publish);
    expect(await screen.findByRole("alert")).toHaveTextContent(/Zusammenfassung/);
    expect(mocks.fetch.mock.calls.some(([url]) => String(url).includes("/api/communication/campaign"))).toBe(false);
  });

  it("detail page shows overview, historical audience, analytics without email opens", async () => {
    render(await CampaignDetailPage({ params: Promise.resolve({ id: "camp-1" }) }));
    expect(screen.getByRole("heading", { level: 1, name: "Mitgliederinfo Frühjahr" })).toBeInTheDocument();
    expect(screen.getByText("Anna Admin")).toBeInTheDocument();
    expect(screen.getByText(/Historischer Snapshot/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Zustellung & Reaktionen" })).toBeInTheDocument();
    expect(screen.queryByText(/E-Mail.*Gelesen/i)).not.toBeInTheDocument();
    expect(screen.getByText(/keine Öffnungs- oder Lese-Analytics/i)).toBeInTheDocument();
  });

  it("legacy restricted audience is read-only rather than opening a lossy campaign editor",async()=>{
    mocks.getCampaignById.mockResolvedValue({...sampleCampaign,status:"DRAFT",scheduleStatus:null,audienceReviewRequired:true});
    render(await CampaignDetailPage({params:Promise.resolve({id:"camp-1"})}));
    expect(screen.getByText(/Dieser Entwurf bleibt schreibgeschützt/)).toBeInTheDocument();
    expect(screen.queryByText("Kampagne bearbeiten")).not.toBeInTheDocument();
    expect(mocks.listZielgruppenForManagement).not.toHaveBeenCalled();
  });

  it("gates recipient detail on engagement permission", async () => {
    mocks.resolveCampaignAuthorization.mockResolvedValue({
      canView: true,
      canSend: true,
      canViewEngagementDetail: false,
    });
    render(await CampaignDetailPage({ params: Promise.resolve({ id: "camp-1" }) }));
    expect(mocks.listCommunicationDeliveryDetail).not.toHaveBeenCalled();
  });

  it("keeps the same detail link in cards below xl and the wide table", async () => {
    mocks.listCampaigns.mockResolvedValue([sampleCampaign]);
    render(await CampaignListPage({ searchParams: Promise.resolve({}) }));
    const links = screen.getAllByRole("link", { name: /^Mitgliederinfo Frühjahr(?:\s|$)/ });
    const tableLink = links.find(link => link.closest("table"));
    const cardLink = links.find(link => link.closest("ul"));
    const href = `/dashboard/communication/kampagnen/${sampleCampaign.id}`;
    expect(tableLink).toHaveAttribute("href", href);
    expect(cardLink).toHaveAttribute("href", href);
    expect(tableLink?.closest("table")?.parentElement).toHaveClass("hidden", "overflow-x-auto", "xl:block");
    expect(cardLink?.closest("ul")).toHaveClass("xl:hidden");
  });

  it("send route permissions align with canonical keys", () => {
    expect(CLUB_COMMUNICATION_SEND_ROUTE_PERMISSIONS).toContain(PERMISSIONS.COMMUNICATION_CLUB_SEND);
  });

  it("analytics panel surfaces skip reasons", () => {
    render(
      <CommunicationDeliveryAnalyticsPanel
        analytics={{
          communicationId: "fixture-communication",
          publication: { communicationStatus: "PUBLISHED", publishedAt: "2026-12-01T10:00:00Z", deliveryAnalyticsApplicable: true, scheduleStatus: null, scheduledAt: null },
          audience: { targetSubjectCount: 1, recipientSnapshotCount: 1, deliveryIdentityCount: 1 },
          channels: {
            inApp: { applicable: true, available: 1, unread: 0, read: 1, acknowledged: 0, responded: 0 },
            push: { applicable: false, deviceAttempts: 0, recipientIdentities: 0, outcomes: { pending: 0, processing: 0, sent: 0, failed: 0, skipped: 0 } },
            email: { applicable: true, pending: 0, processing: 0, sent: 0, failed: 0, skipped: 2, openOrReadTracking: false, skipReasons: { preferenceDisabled: 1, consentRequired: 1, channelUnavailable: 0, missingOrInvalidEmail: 0, other: 0 } },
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
  });
});
