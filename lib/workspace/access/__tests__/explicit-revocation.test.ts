import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createEmptyWorkspaceResourceGraph } from "../resource-graph";
import {
  canWorkspaceView, canWorkspaceManage, computeAuthorizedReadableResourceIds,
  getWorkspaceResourceAclEffectiveAccessLevel, type WorkspaceActorContext,
} from "../workspace-authorization";
import { buildWorkspaceReadWhere } from "../query-predicate";
import { validateMoveDoesNotWidenEffectiveAccess, WorkspaceMoveValidationError } from "../move-validation";
import { chain, folderNode, rootOrganisationView, grant, TENANT } from "./fixtures";

function fixture() {
  const graph = createEmptyWorkspaceResourceGraph(TENANT);
  graph.folders.set("root", { id: "root", parentId: null, accessInheritanceMode: "EXPLICIT" });
  graph.folders.set("branch", { id: "branch", parentId: "root", accessInheritanceMode: "EXPLICIT" });
  graph.folders.set("nested", { id: "nested", parentId: "branch", accessInheritanceMode: "INHERIT" });
  graph.documents.set("direct", { id: "direct", folderId: null, accessInheritanceMode: "EXPLICIT" });
  graph.documents.set("sibling", { id: "sibling", folderId: "root", accessInheritanceMode: "INHERIT" });
  graph.documents.set("inherited", { id: "inherited", folderId: "nested", accessInheritanceMode: "INHERIT" });
  graph.documents.set("own", { id: "own", folderId: "nested", accessInheritanceMode: "EXPLICIT" });
  graph.folderGrants.set("root", [grant({ folderId: "root", subjectType: "ORGANISATION", accessLevel: "VIEW" })]);
  const personal = grant({ folderId: "branch", personId: "reader", subjectType: "PERSON", accessLevel: "VIEW" });
  graph.folderGrants.set("branch", [personal]);
  for (const documentId of ["own", "direct"]) {
    graph.documentGrants.set(documentId, [{ ...personal, resourceType: "DOCUMENT", documentId, folderId: null }]);
  }
  const actor: WorkspaceActorContext = {
    graph, identity: { tenantId: TENANT, personId: "reader", userId: "user" },
    membership: {
      tenantId: TENANT, personId: "reader", orgUnitIds: new Set(), teamIds: new Set(), roleAssignments: [],
    },
    permissionKeys: [PERMISSIONS.WORKSPACE_VIEW, PERMISSIONS.WORKSPACE_MANAGE],
    isCanonicalTenantClubAdmin: false,
  };
  return { graph, actor, personal };
}

const doc = (documentId: string) => ({ resourceType: "DOCUMENT" as const, documentId });

describe("Workspace explicit rule removal", () => {
  it("removing the last personal grant does not turn a private document into a club-wide document", async () => {
    const { graph, actor } = fixture();
    expect(canWorkspaceView(actor, doc("direct"))).toBe(true);
    graph.documentGrants.delete("direct");
    expect(canWorkspaceView(actor, doc("direct"))).toBe(false);
    expect((await buildWorkspaceReadWhere(actor)).documentIds).not.toContain("direct");
  });

  it("an empty explicit branch restricts descendants with inherited and direct grants", () => {
    const { graph, actor, personal } = fixture();
    expect(canWorkspaceView(actor, doc("own"))).toBe(true);
    expect(canWorkspaceView(actor, doc("inherited"))).toBe(true);
    graph.folderGrants.set("branch", []);
    expect(computeAuthorizedReadableResourceIds(actor)).toEqual({
      folderIds: ["root"], documentIds: ["direct", "sibling"],
    });
    graph.folderGrants.set("branch", [personal]);
    expect(canWorkspaceView(actor, doc("own"))).toBe(true);
    expect(canWorkspaceView(actor, doc("inherited"))).toBe(true);
  });

  it("prevents a move from restoring access after the last grant was removed", () => {
    const closed = folderNode({ id: "closed", mode: "EXPLICIT", grants: [] });
    const child = folderNode({ id: "child", mode: "INHERIT", grants: [] });
    const outside = rootOrganisationView();
    const before = chain([closed, child]);
    const after = chain([outside, child]);
    expect(() => validateMoveDoesNotWidenEffectiveAccess({
      resourceChainBefore: before, resourceChainAfter: after,
    })).toThrow(WorkspaceMoveValidationError);
    expect(() => validateMoveDoesNotWidenEffectiveAccess({
      resourceChainBefore: before, resourceChainAfter: before,
    })).not.toThrow();
  });

  it("keeps recovery by the canonical club administrator separate from document grants", () => {
    const { actor, graph } = fixture();
    graph.documentGrants.set("direct", []);
    actor.isCanonicalTenantClubAdmin = true;
    expect(getWorkspaceResourceAclEffectiveAccessLevel(actor, doc("direct"))).toBeNull();
    expect(canWorkspaceManage(actor, doc("direct"))).toBe(true);
    actor.identity.tenantId = "unrelated";
    expect(canWorkspaceManage(actor, doc("direct"))).toBe(false);
  });

  it("preserves inherited root behaviour and real organisation grants", () => {
    const { graph, actor } = fixture();
    graph.documents.set("existing", { id: "existing", folderId: null, accessInheritanceMode: "INHERIT" });
    expect(canWorkspaceView(actor, doc("existing"))).toBe(true);
    expect(canWorkspaceView(actor, doc("sibling"))).toBe(true);
    actor.permissionKeys = [];
    expect(canWorkspaceView(actor, doc("sibling"))).toBe(false);
  });
});
