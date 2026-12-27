import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  buildRuleJsonFromEditor,
  editorDefinitionToAudienceSpec,
  ruleJsonToEditorDefinition,
} from "@/lib/communication/zielgruppen/rule-mapper";
import { EMPTY_ZIELGRUPPE_EDITOR_DEFINITION } from "@/lib/communication/zielgruppen/editor-model";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import { extractResolverClauseFromRuleJson } from "@/lib/communication/zielgruppen/rule-document";
import {
  validateZielgruppeEditorDefinition,
  validateZielgruppeName,
} from "@/lib/communication/zielgruppen/validation";
import { summarizeZielgruppeDefinition } from "@/lib/communication/zielgruppen/summary";
import {
  createZielgruppe,
  archiveZielgruppe,
  restoreZielgruppe,
  updateZielgruppe,
  listZielgruppenForManagement,
  ZielgruppeManagementError,
} from "@/lib/communication/zielgruppen/management-service";

const mocks = vi.hoisted(() => ({
  targetGroup: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  orgUnit: { findMany: vi.fn() },
  team: { findMany: vi.fn() },
  person: { findMany: vi.fn() },
  role: { findMany: vi.fn() },
  auditLog:{create:vi.fn()},
  authority:vi.fn(),
}));

vi.mock("../mutation-authority",()=>({hasZielgruppeMutationAuthority:mocks.authority}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {...mocks,$transaction:async(fn:(tx:typeof mocks)=>Promise<unknown>)=>fn(mocks)},
}));
const actor={tenantKey:"fictional-tenant",userId:"fictional-user"};

describe("SCE-COMM-02 Zielgruppen management", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authority.mockReset().mockResolvedValue(true);
    mocks.auditLog.create.mockResolvedValue({});
    mocks.orgUnit.findMany.mockResolvedValue([]);
    mocks.team.findMany.mockResolvedValue([]);
    mocks.person.findMany.mockResolvedValue([]);
    mocks.role.findMany.mockResolvedValue([]);
  });

  it("maps editor definition to valid CommunicationAudienceSpec (COMM-01)", () => {
    const doc = buildRuleJsonFromEditor({
      definition: {
        ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
        orgUnitIds: ["ou-1"],
        teamIds: ["team-1"],
        includePersonIds: ["p-1"],
        excludePersonIds: ["p-2"],
      },
      roleKeys: ["trainer"],
    });
    expect(validateCommunicationAudienceSpec(doc.audience)).toBeNull();
    expect(doc.resolverClause?.type).toBe("union");
  });

  it("whole organisation stores structural intent without materialising persons", () => {
    const doc = buildRuleJsonFromEditor({
      definition: {
        ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
        wholeOrganisation: true,
      },
      roleKeys: [],
    });
    expect(doc.audience.components[0]?.structural?.wholeOrganisation).toBe(true);
    expect(doc.resolverClause).toBeNull();
    expect(extractResolverClauseFromRuleJson(doc)).toBeNull();
  });

  it("rejects include/exclude overlap in validation", () => {
    const err = validateZielgruppeEditorDefinition(
      {
        ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
        orgUnitIds: ["ou-1"],
        includePersonIds: ["p-1"],
        excludePersonIds: ["p-1"],
      },
      [],
    );
    expect(err).toMatch(/ausgeschlossen/i);
  });

  it("summarises structural counts without recipient totals", () => {
    const summary = summarizeZielgruppeDefinition({
      ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
      orgUnitIds: ["a", "b", "c"],
      teamIds: ["t1"],
      roleIds: ["r1"],
      includePersonIds: ["p1", "p2"],
    });
    expect(summary.parts.some((p) => p.includes("3 Organisationseinheiten"))).toBe(true);
    expect(summary.parts.some((p) => p.match(/^\d+ Empfänger/))).toBe(false);
  });

  it("createZielgruppe rejects cross-tenant org unit", async () => {
    mocks.orgUnit.findMany.mockResolvedValue([{ id: "ou-1", tenantId: "other" }]);
    await expect(
      createZielgruppe({
        actor,
        tenantId: "tenant-a",
        name: "Test",
        definition: {
          ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
          orgUnitIds: ["ou-1"],
        },
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("createZielgruppe persists v2 rule document", async () => {
    mocks.targetGroup.findFirst.mockImplementation(async ({where})=>where.id==="tg-1"?{id:"tg-1"}:null);
    mocks.role.findMany.mockResolvedValue([{ id: "role-1", key: "trainer" }]);
    mocks.targetGroup.create.mockImplementation(async ({ data }) => ({
      id: "tg-new",
      ...data,
    }));

    await createZielgruppe({
        actor,
      tenantId: "tenant-a",
      name: "Alle Trainer",
      definition: {
        ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
        roleIds: ["role-1"],
      },
    });

    expect(mocks.role.findMany).toHaveBeenCalled();
    const payload = mocks.targetGroup.create.mock.calls[0][0].data.ruleJson;
    expect(mocks.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({action:"TARGET_GROUP_CREATED",tenantId:"tenant-a",actorUserId:actor.userId})}));
    expect(payload.schemaVersion).toBe(2);
    expect(validateCommunicationAudienceSpec(payload.audience)).toBeNull();
  });

  it("denies mutation before reading or writing group records without explicit permission",async()=>{
    mocks.authority.mockResolvedValue(false);
    await expect(createZielgruppe({tenantId:"tenant-a",actor,name:"Synthetic",definition:{...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,wholeOrganisation:true}})).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(mocks.targetGroup.create).not.toHaveBeenCalled();
    expect(mocks.auditLog.create).not.toHaveBeenCalled();
  });

  it("does not report a successful update when strict audit fails",async()=>{
    mocks.targetGroup.findUnique.mockResolvedValue({id:"tg-1",tenantId:"tenant-a",updatedAt:new Date(),status:"ACTIVE",ruleJson:null});
    mocks.targetGroup.update.mockResolvedValue({id:"tg-1",status:"ACTIVE"});
    mocks.auditLog.create.mockRejectedValueOnce(new Error("Synthetic audit failure"));
    await expect(updateZielgruppe({tenantId:"tenant-a",actor,targetGroupId:"tg-1",name:"Synthetic"})).rejects.toThrow("Synthetic audit failure");
  });

  it("listZielgruppenForManagement is tenant-scoped", async () => {
    mocks.targetGroup.findMany.mockResolvedValue([]);
    await listZielgruppenForManagement({ tenantId: "tenant-a", statusFilter: "ALL" });
    expect(mocks.targetGroup.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: "tenant-a" }),
      }),
    );
  });

  it("archive and restore toggle status", async () => {
    mocks.targetGroup.findUnique.mockResolvedValue({ id: "tg-1", tenantId: "tenant-a" });
    mocks.targetGroup.update.mockResolvedValue({ id: "tg-1", status: "ARCHIVED" });

    await archiveZielgruppe("tenant-a", "tg-1",actor);
    expect(mocks.targetGroup.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ARCHIVED" }),
      }),
    );

    mocks.targetGroup.update.mockResolvedValue({ id: "tg-1", status: "ACTIVE" });
    await restoreZielgruppe("tenant-a", "tg-1",actor);
    expect(mocks.targetGroup.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "ACTIVE" }),
      }),
    );
  });

  it("validates required name", () => {
    expect(validateZielgruppeName("  ")).toMatch(/erforderlich/);
  });

  it("round-trips editor state through v2 rule json", () => {
    const spec = editorDefinitionToAudienceSpec(
      {
        ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
        orgUnitIds: ["ou-1"],
      },
      [],
    );
    const doc = buildRuleJsonFromEditor({
      definition: ruleJsonToEditorDefinition(
        buildRuleJsonFromEditor({
          definition: {
            ...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,
            orgUnitIds: ["ou-1"],
          },
          roleKeys: [],
        }),
      ),
      roleKeys: [],
    });
    expect(doc.audience.components[0]?.structural?.orgUnitIds).toEqual(["ou-1"]);
    expect(validateCommunicationAudienceSpec(spec)).toBeNull();
  });

  it("update rejects wrong tenant", async () => {
    mocks.targetGroup.findUnique.mockResolvedValue({ id: "tg-1", tenantId: "tenant-b" });
    await expect(
      updateZielgruppe({ actor, tenantId: "tenant-a", targetGroupId: "tg-1", name: "X" }),
    ).rejects.toBeInstanceOf(ZielgruppeManagementError);
  });
});

it("legacy rule mapping never shares mutable arrays between tenant requests",()=>{
  const first=ruleJsonToEditorDefinition({type:"personIds",value:["fictional-a"]});
  const second=ruleJsonToEditorDefinition({type:"teamIds",value:["fictional-b"]});
  expect(first.includePersonIds).toEqual(["fictional-a"]);
  expect(second.includePersonIds).toEqual([]);
  expect(second.teamIds).toEqual(["fictional-b"]);
  expect(ruleJsonToEditorDefinition(null).teamIds).toEqual([]);
  expect(ruleJsonToEditorDefinition(null).includePersonIds).toEqual([]);
});

it("invalid untrusted editor definition is rejected before selector queries",async()=>{
  const {validateZielgruppeEditorShape}=await import("../validation");
  for(const invalid of [{},null,{...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,compositionMode:["UNION"]},{...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,teamIds:["a","a"]},{...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,roleIds:[" a"]}]){
    expect(validateZielgruppeEditorShape(invalid)).toBe("Ungültige Zieldefinition.");
  }
});
