// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  requireAnyPermission: vi.fn(),
  getActiveTenant: vi.fn(),
  getRequestEffectivePermissions: vi.fn(),
  workspaceOverride: vi.fn(),
  listVorlagenForManagement: vi.fn(),
  getVorlageForManagement: vi.fn(),
  getTemplateUsageSummary: vi.fn(),
  resolvePlatformTemplateAuthorization: vi.fn(),
  requirePlatformTemplateManage: vi.fn(),
  listZielgruppenForManagement: vi.fn(),
  resolveSponsorAudienceAuthorization: vi.fn(),
  listPlatformCommunicationTemplates: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: mocks.requireAnyPermission,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.getActiveTenant }));
vi.mock("@/lib/communication/request-workspace-access", async () => {
  const { resolveLiveCommunicationHubCapabilityAccess } = await import("@/lib/communication/hub-access");
  return { getRequestCommunicationWorkspaceAccess: async (...args: unknown[]) => {
    const explicit = mocks.workspaceOverride(...args);
    if (explicit !== undefined) return explicit;
    const { tenant } = await mocks.getRequestEffectivePermissions(...args);
    return { tenantPermissions: tenant, access: resolveLiveCommunicationHubCapabilityAccess({
      tenant, denied: new Set(), legacyDomainAdmin: tenant.includes("users.manage_memberships"),
    }) };
  } };
});

vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: mocks.getRequestEffectivePermissions,
}));
vi.mock("@/lib/communication/templates/template-management-service", () => ({
  listVorlagenForManagement: mocks.listVorlagenForManagement,
  getVorlageForManagement: mocks.getVorlageForManagement,
  templateKindAllowedForMitteilungComposer: (kind: string) =>
    kind === "ANNOUNCEMENT" || kind === "ALERT",
  DIRECT_MESSAGE_TEMPLATE_BOUNDARY: "boundary",
}));
vi.mock("@/lib/communication/templates/template-usage-references", () => ({
  getTemplateUsageSummary: mocks.getTemplateUsageSummary,
}));
vi.mock("@/lib/communication/templates/platform-template-authorization", () => ({
  resolvePlatformTemplateAuthorization: mocks.resolvePlatformTemplateAuthorization,
  requirePlatformTemplateManage: mocks.requirePlatformTemplateManage,
}));
vi.mock("@/lib/communication/templates/platform-template-service", () => ({
  listPlatformCommunicationTemplates: mocks.listPlatformCommunicationTemplates,
}));
vi.mock("@/lib/communication/zielgruppen/management-service", () => ({
  listZielgruppenForManagement: mocks.listZielgruppenForManagement,
}));
vi.mock("@/lib/sponsoring/sponsor-authorization", () => ({
  resolveSponsorAudienceAuthorization: mocks.resolveSponsorAudienceAuthorization,
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { sponsorOrganisation: { findMany: vi.fn().mockResolvedValue([]) } } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn(),
  notFound: vi.fn(() => { throw new Error("NOT_FOUND"); }),
}));

import CommunicationTemplatesPage from "../vorlagen/page";
import NewVorlagePage from "../vorlagen/new/page";
import VorlageDetailPage from "../vorlagen/[id]/page";
import VorlageManagementForm from "@/components/admin/communication/vorlagen/VorlageManagementForm";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { VORLAGEN_OVERVIEW_DESCRIPTION } from "@/lib/communication/templates/vorlagen-display";
import { PLATFORM_COMMUNICATION_TEMPLATE_KINDS } from "@/lib/communication/templates/platform-template-constants";

const TENANT_ID = "tenant-vl-ux";

const sampleRow = {
  id: "tpl-1",
  name: "Saisonstart",
  description: "Willkommen",
  kind: "ANNOUNCEMENT" as const,
  status: "ACTIVE",
  subject: "Saison 26/27",
  updatedAt: "2026-06-01T10:00:00.000Z",
  applicabilityLabel: "Mitteilungen",
  contentPreview: "Liebe Mitglieder…",
  usageCount: 2,
  creatorDisplayName: "Alex Admin",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.workspaceOverride.mockReset();
  mocks.requireAnyPermission.mockResolvedValue({ user: { id: "user-1" } });
  mocks.getActiveTenant.mockResolvedValue({ id: TENANT_ID, key: "fc-test" });
  mocks.getRequestEffectivePermissions.mockResolvedValue({
    tenant: [PERMISSIONS.COMMUNICATION_TEMPLATES_MANAGE, PERMISSIONS.COMMUNICATION_CLUB_SEND],
  });
  mocks.resolvePlatformTemplateAuthorization.mockResolvedValue({ canManage: true, canView: true });
  mocks.requirePlatformTemplateManage.mockResolvedValue(undefined);
  mocks.listVorlagenForManagement.mockResolvedValue([]);
  mocks.listZielgruppenForManagement.mockResolvedValue([
    { id: "tg-1", name: "Alle Trainer", status: "ACTIVE" },
  ]);
  mocks.resolveSponsorAudienceAuthorization.mockResolvedValue({ canViewSponsorData: false });
  mocks.getTemplateUsageSummary.mockResolvedValue({ references: [], totalCount: 0, truncated: false });
  mocks.listPlatformCommunicationTemplates.mockResolvedValue([]);
  global.fetch = mocks.fetch as unknown as typeof fetch;
});

describe("SCE-COMM-UX-07 Vorlagen", () => {
  it("denies template detail before fetching any record or usage data", async () => {
    mocks.resolvePlatformTemplateAuthorization.mockResolvedValue({ canManage: false, canView: false });
    await expect(VorlageDetailPage({ params: Promise.resolve({ id: "tpl-1" }) })).rejects.toThrow("NOT_FOUND");
    expect(mocks.getVorlageForManagement).not.toHaveBeenCalled();
    expect(mocks.getTemplateUsageSummary).not.toHaveBeenCalled();
  });

  it("overview renders with description and Neue Vorlage when authorized", async () => {
    render(await CommunicationTemplatesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { level: 1, name: "Vorlagen" })).toBeInTheDocument();
    expect(screen.getByText(VORLAGEN_OVERVIEW_DESCRIPTION)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Neue Vorlage/i }).length).toBeGreaterThan(0);
  });

  it("shows empty state without templates", async () => {
    render(await CommunicationTemplatesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Noch keine Vorlagen")).toBeInTheDocument();
  });

  it("lists templates in table and mobile list", async () => {
    mocks.listVorlagenForManagement.mockResolvedValue([sampleRow]);
    render(await CommunicationTemplatesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getAllByText("Saisonstart").length).toBeGreaterThan(0);
    expect(screen.getByText("2×")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Vorlagen" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Vorlagen" })).toBeInTheDocument();
  });

  it("filtered empty state mentions reset", async () => {
    render(await CommunicationTemplatesPage({ searchParams: Promise.resolve({ q: "xyz" }) }));
    expect(screen.getByText(/Keine Vorlagen gefunden/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Filter zurücksetzen/i })).toBeInTheDocument();
  });

  it("create page opens wizard basics", async () => {
    render(await NewVorlagePage());
    expect(screen.getByRole("heading", { level: 1, name: "Neue Vorlage" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Name/i)).toBeInTheDocument();
  });

  it("editor validates name on step advance", async () => {
    const user = userEvent.setup();
    render(
      <VorlageManagementForm
        mode="create"
        canManage
        targetGroups={[{ id: "tg-1", name: "Trainer", status: "ACTIVE" }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Weiter" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Name ist erforderlich/i);
  });

  it("keeps a text-only template text-only and offers channel switches", async () => {
    const user = userEvent.setup();
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({id:"tpl"}), {status:200}));
    render(<VorlageManagementForm mode="edit" templateId="tpl" canManage targetGroups={[]}
      defaultValues={{kind:"CAMPAIGN",name:"Fiktiv",bodyText:"Text",audienceSpec:null}} />);
    await user.click(screen.getByRole("button",{name:"Weiter"}));
    await user.click(screen.getByRole("button",{name:"Weiter"}));
    expect(screen.getByRole("radio",{name:"Keine Standard-Zielgruppe"})).toBeChecked();
    expect(screen.getByRole("switch",{name:"E-Mail"})).toHaveAttribute("aria-checked","true");
    expect(screen.getByRole("option",{name:"Partnerwerbung"})).toBeDisabled();
    await user.click(screen.getByRole("switch",{name:"E-Mail"}));
    await user.click(screen.getByRole("button",{name:"Weiter"}));
    await user.click(screen.getByRole("button",{name:"Speichern"}));
    await vi.waitFor(()=>expect(mocks.fetch).toHaveBeenCalled());
    const [,request] = mocks.fetch.mock.calls.find(([url]) => String(url).endsWith("/templates/tpl"))!;
    expect(JSON.parse(String(request.body))).toMatchObject({audienceSpec:null,orchestration:{channels:{email:false}}});
  });

  it("keeps the restricted purpose locked when editing a partner advertising template",async()=>{
    const user=userEvent.setup();
    render(<VorlageManagementForm mode="edit" templateId="p" targetGroups={[]} canPlanSponsorCampaign
      defaultValues={{kind:"CAMPAIGN",name:"Fiktiv",bodyText:"Text",orchestration:{schemaVersion:1,channels:{email:true,inApp:true,push:true},scheduling:{mode:"IMMEDIATE",scheduledAt:null},purpose:"PARTNER_ADVERTISING"}}}/>);
    await user.click(screen.getByRole("button",{name:"Weiter"}));
    await user.click(screen.getByRole("button",{name:"Weiter"}));
    expect(screen.getByLabelText("Zweck (optional)")).toBeDisabled();
    expect(screen.getByText(/Sponsor-Vorlagen bleiben auf Kampagnenentwürfe beschränkt/)).toBeInTheDocument();
  });

  it("supported kind options match COMM-16", () => {
    expect(PLATFORM_COMMUNICATION_TEMPLATE_KINDS).toEqual([
      "CAMPAIGN",
      "MESSAGE",
      "ANNOUNCEMENT",
      "ALERT",
    ]);
  });

  it("detail shows usage panel and metadata", async () => {
    mocks.getVorlageForManagement.mockResolvedValue({
      id: "tpl-1",
      name: "Saisonstart",
      description: null,
      kind: "CAMPAIGN",
      status: "ACTIVE",
      internalName: "intern",
      subject: "Hi",
      bodyText: "Text",
      audienceSpec: null,
      orchestration: {
        schemaVersion: 1,
        channels: { inApp: true, push: true, email: false },
        scheduling: { mode: "IMMEDIATE", scheduledAt: null, timezone: null },
      },
      updatedAt: "2026-06-01T10:00:00.000Z",
      createdAt: "2026-01-01T10:00:00.000Z",
      creatorDisplayName: "Alex Admin",
      audienceSummary: "Ganzer Verein",
    });
    render(
      await VorlageDetailPage({
        params: Promise.resolve({ id: "tpl-1" }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(screen.getByRole("heading", { level: 1, name: "Saisonstart" })).toBeInTheDocument();
    expect(screen.getByText(/Verwendet in/i)).toBeInTheDocument();
    expect(screen.getByText("Alex Admin")).toBeInTheDocument();
  });

  it("restricted saved audience keeps archived-safe detail but no edit, duplicate or draft creation",async()=>{
    mocks.getVorlageForManagement.mockResolvedValue({
      id:"tpl-legacy",name:"Fiktive Vorlage",kind:"CAMPAIGN",status:"ACTIVE",bodyText:"Fiktiv",
      audienceSpec:{composition:"UNION",components:[{savedTargetGroupIds:["fixture"]}]},
      audienceReviewRequired:true,savedAudienceUnavailable:true,
      orchestration:{schemaVersion:1,channels:{inApp:true,push:false,email:false},scheduling:{mode:"IMMEDIATE",scheduledAt:null}},
      createdAt:"2026-01-01T10:00:00.000Z",updatedAt:"2026-01-01T10:00:00.000Z",
    });
    render(await VorlageDetailPage({params:Promise.resolve({id:"tpl-legacy"}),searchParams:Promise.resolve({edit:"1"})}));
    expect(screen.getByText(/Diese Vorlage ist schreibgeschützt/)).toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Duplizieren"})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:"Entwurf erstellen"})).not.toBeInTheDocument();
    expect(screen.queryByTestId("vorlage-save")).not.toBeInTheDocument();
  });

  it("background asset unchanged", () => {
    const buf = readFileSync(join(process.cwd(), "public/images/background/SCE_background.png"));
    const hash = createHash("sha256").update(buf).digest("hex");
    expect(hash).toBe("583698dfdf8562c192ef1f1b8319c3681e888d13d049ee2ac6c96d7cbf76eb09");
  });
});
