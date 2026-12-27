import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_ZIELGRUPPE_EDITOR_DEFINITION } from "../editor-model";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), tenant: vi.fn(), access: vi.fn(), scope: vi.fn(),
  resolution: vi.fn(), candidates: vi.fn(), provenance: vi.fn(),
  person: vi.fn(), roles: vi.fn(),
}));
vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: mocks.session }));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.tenant }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: mocks.access }));
vi.mock("@/lib/communication/platform/recipient-resolution/sender-communication-scope", () => ({ resolveSenderCommunicationScope: mocks.scope }));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients", () => ({ resolveCommunicationRecipients: mocks.resolution }));
vi.mock("@/lib/communication/platform/recipient-resolution/audience-candidate-resolver", () => ({ resolveAudienceCandidates: mocks.candidates }));
vi.mock("../audience-provenance-service", () => ({ buildZielgruppePreviewProvenance: mocks.provenance }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { person: { findMany: mocks.person }, role: { findMany: mocks.roles } } }));

import { previewZielgruppeRecipients } from "../preview-service";

const input = { definition: { ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION, wholeOrganisation: true } };
const grant = (contact = false) => ({
  tenant: [PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE, ...(contact ? [PERMISSIONS.PEOPLE_CONTACT_VIEW] : [])],
  platform: [], denied: new Set<string>(),
});
const scope = (ids: string[], limited: boolean) => ({ scope: { allowedSubjectPersonIds: new Set(ids) }, previewScopeLimited: limited });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user: { id: "actual", effectiveUserId: "effective" } });
  mocks.tenant.mockResolvedValue({ id: "tenant", key: "key" });
  mocks.access.mockResolvedValue(grant());
  mocks.scope.mockResolvedValue(scope(["own", "excluded"], true));
  mocks.resolution.mockResolvedValue({
    candidatePersonIds: ["own","excluded","other"], effectiveRecipientPersonIds: ["own","other"],
    excludedRecipients: [{ personId: "other", reasonCodes: ["OUTSIDE_SENDER_SCOPE"] }],
    metadata: { senderScopeLimitedPreview: true },
  });
  mocks.candidates.mockResolvedValue({ candidateExternalContactIds: ["external"] });
  mocks.person.mockResolvedValue([{ id: "own", firstName: "Test", lastName: "Person" }]);
  mocks.provenance.mockResolvedValue([]);
});

describe("private Zielgruppen preview", () => {
  it("requires current effective actor rights before audience lookup", async () => {
    mocks.access.mockResolvedValue({ ...grant(), denied: new Set([PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE]) });
    await expect(previewZielgruppeRecipients(input)).rejects.toThrow("Keine Berechtigung");
    expect(mocks.access).toHaveBeenCalledWith(expect.anything(), { tenantId: "tenant", tenantKey: "key", userId: "effective" });
    expect(mocks.resolution).not.toHaveBeenCalled();
  });

  it("masks counts, paths, contacts and excluded people outside scope", async () => {
    const result = await previewZielgruppeRecipients(input);
    expect(result).toMatchObject({ candidates: 2, excluded: 1, effective: 1, externalCount: 0, scopeNotice: expect.any(String),
      recipients: [{ personId: "own", displayName: "Test Person", includedPaths: [{ code: "ROLE", label: "Im Berechtigungsumfang" }] }] });
    expect(result.recipients[0]).not.toHaveProperty("email");
    expect(mocks.provenance).not.toHaveBeenCalled();
    expect(mocks.person).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "tenant", isActive: true, id: { in: ["own"] } } }));
  });

  it("requires contact right independently of full audience scope", async () => {
    mocks.scope.mockResolvedValue(scope(["own","excluded","other"], false));
    mocks.resolution.mockResolvedValue({ candidatePersonIds: ["own"], effectiveRecipientPersonIds: ["own"], excludedRecipients: [],
      metadata: { senderScopeLimitedPreview: false } });
    expect(await previewZielgruppeRecipients(input)).toMatchObject({ externalCount: 0, scopeNotice: null });
    expect(mocks.provenance).toHaveBeenCalledWith(expect.objectContaining({ externalContactIds: [], includeContactDetails: false }));
    mocks.access.mockResolvedValue(grant(true));
    expect(await previewZielgruppeRecipients(input)).toMatchObject({ externalCount: 1 });
    expect(mocks.provenance).toHaveBeenCalledWith(expect.objectContaining({ externalContactIds: ["external"], includeContactDetails: true }));
  });

  it("fails closed if an exclusion role cannot be found in the active tenant", async () => {
    mocks.roles.mockResolvedValue([]);
    await expect(previewZielgruppeRecipients({ definition: { ...input.definition, excludeRoleIds: ["unknown"] } })).rejects.toThrow("Ungültige Zieldefinition");
    expect(mocks.roles).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: ["unknown"] }, tenantId: "tenant", scope: "TENANT", isArchived: false, isTemplate: false } }));
    expect(mocks.resolution).not.toHaveBeenCalled();
  });

  it("denies a preview after its group permission or scope is revoked", async () => {
    mocks.access.mockResolvedValueOnce(grant()).mockResolvedValueOnce(null);
    await expect(previewZielgruppeRecipients(input)).rejects.toThrow("Keine Berechtigung");
    mocks.access.mockResolvedValue(grant());
    mocks.scope.mockResolvedValueOnce(scope(["own","excluded"], true)).mockResolvedValueOnce(scope([],true));
    await expect(previewZielgruppeRecipients(input)).rejects.toThrow("Berechtigungsumfang geändert");
  });
});
