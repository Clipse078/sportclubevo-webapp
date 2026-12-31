import { WorkspaceAccessInheritanceMode as Mode, WorkspaceAccessSubjectType as Subject, WorkspaceResourceType } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { validateMoveDoesNotWidenEffectiveAccess } from "@/lib/workspace/access/move-validation";
import { evaluateWorkspaceDocumentMove } from "@/lib/workspace/access/document-move-authorization";
import { evaluateWorkspaceFolderMove } from "@/lib/workspace/access/folder-move-authorization";
import type { WorkspaceActorContext } from "@/lib/workspace/access/workspace-authorization";
import type { WorkspaceResourceGraph } from "@/lib/workspace/access/resource-graph";
import type { WorkspaceAccessGrantSnapshot } from "@/lib/workspace/access/types";
import { chain, folderNode, grant, rootOrganisationView, TENANT } from "./fixtures";

type Level = WorkspaceAccessGrantSnapshot["accessLevel"];
const person=(personId:string,accessLevel:Level="EDIT")=>grant({subjectType:Subject.PERSON,personId,accessLevel});
const team=(teamId:string,accessLevel:Level="EDIT")=>grant({subjectType:Subject.TEAM,teamId,accessLevel});
const org=(orgUnitId:string,accessLevel:Level="EDIT")=>grant({subjectType:Subject.ORG_UNIT,orgUnitId,accessLevel});
const role=(orgUnitId:string|null,teamId:string|null,accessLevel:Level="EDIT")=>grant({subjectType:Subject.ROLE,roleFunctionKey:"trainer",roleScopeOrgUnitId:orgUnitId,roleScopeTeamId:teamId,accessLevel});
const folder=(id:string,grants:WorkspaceAccessGrantSnapshot[])=>folderNode({id,mode:Mode.EXPLICIT,grants});
const doc={...folderNode({id:"document",mode:Mode.INHERIT,grants:[]}),resourceType:WorkspaceResourceType.DOCUMENT};
const compare=(before:ReturnType<typeof folderNode>,after:ReturnType<typeof folderNode>)=>validateMoveDoesNotWidenEffectiveAccess({resourceChainBefore:chain([before,doc]),resourceChainAfter:chain([after,doc])});

function graphFor(source:ReturnType<typeof folderNode>,destination:ReturnType<typeof folderNode>,extra:ReturnType<typeof folderNode>[]=[]):WorkspaceResourceGraph{
  const nodes=[source,destination,...extra];
  return {tenantId:TENANT,folders:new Map(nodes.map(node=>[node.id,{id:node.id,parentId:node.parentFolderId,accessInheritanceMode:node.accessInheritanceMode}])),documents:new Map([["document",{id:"document",folderId:source.id,accessInheritanceMode:Mode.INHERIT}]]),folderGrants:new Map(nodes.map(node=>[node.id,[...node.grants]])),documentGrants:new Map()};
}
function actor(graph:WorkspaceResourceGraph,personId="editor"):WorkspaceActorContext{
  return {identity:{tenantId:TENANT,userId:"user",personId},membership:{tenantId:TENANT,personId,orgUnitIds:new Set(),teamIds:new Set(),roleAssignments:[]},permissionKeys:[PERMISSIONS.WORKSPACE_VIEW,PERMISSIONS.WORKSPACE_MANAGE],graph,isCanonicalTenantClubAdmin:false};
}

describe("workspace move access-path containment, not audience cardinality",()=>{
  it("rejects the authenticated regression: an extra VIEW recipient at the same predicate cardinality",()=>{
    expect(()=>compare(folder("source",[person("editor")]),folder("destination",[person("editor"),person("outsider","VIEW")]))).toThrow(/widen/);
  });
  it("rejects replacement of person, team or org-unit identities at equal cardinality and equal level",()=>{
    for(const [a,b] of [[person("a"),person("b")],[team("a"),team("b")],[org("a"),org("b")]]){
      expect(()=>compare(folder("source",[a!]),folder("destination",[b!]))).toThrow(/widen/);
    }
  });
  it("rejects role scope removal or swapping and allows explicit narrowing within the same function",()=>{
    expect(()=>compare(folder("source",[role("org-a","team-a")]),folder("destination",[role(null,"team-a")]))).toThrow(/widen/);
    expect(()=>compare(folder("source",[role("org-a","team-a")]),folder("destination",[role("org-a","team-b")]))).toThrow(/widen/);
    expect(compare(folder("source",[role(null,null)]),folder("destination",[role("org-a","team-a")]))).toBe("REDUCTION");
  });
  it("rejects dropping an inherited AND predicate even when an explicit person restriction remains",()=>{
    const restricted=folder("restricted",[team("team-a","EDIT")]);
    const child=folder("child",[person("editor","VIEW")]);
    expect(()=>validateMoveDoesNotWidenEffectiveAccess({resourceChainBefore:chain([restricted,child]),resourceChainAfter:chain([rootOrganisationView(),child])})).toThrow(/widen/);
  });
  it("never assumes a specific person, team or role satisfies a different dynamic audience after reparenting",()=>{
    expect(()=>compare(folder("source",[team("team-a")]),folder("destination",[person("editor")]))).toThrow(/widen/);
    expect(()=>compare(folder("source",[org("org-a")]),folder("destination",[team("team-a")]))).toThrow(/widen/);
  });
  it("rejects increasing access level for a retained audience and classifies lowering the level",()=>{
    expect(()=>compare(folder("source",[person("editor","VIEW")]),folder("destination",[person("editor","EDIT")]))).toThrow(/widen/);
    expect(()=>compare(folder("source",[person("editor","EDIT")]),folder("destination",[person("editor","MANAGE")]))).toThrow(/widen/);
    expect(compare(folder("source",[person("editor","MANAGE")]),folder("destination",[person("editor","EDIT")]))).toBe("REDUCTION");
  });
  it("classifies removal of an OR audience and equivalent audiences across different folder IDs",()=>{
    expect(compare(folder("source",[person("editor"),person("viewer","VIEW")]),folder("destination",[person("editor")]))).toBe("REDUCTION");
    expect(compare(folder("source",[person("editor"),person("viewer","VIEW")]),folder("destination",[person("viewer","VIEW"),person("editor")]))).toBe("NONE");
  });
  it("honors closed explicit policies and organisation-wide reductions without reopening a closed resource",()=>{
    const closed=folder("closed",[]);
    expect(()=>compare(closed,rootOrganisationView())).toThrow(/widen/);
    expect(compare(rootOrganisationView(),closed)).toBe("REDUCTION");
    expect(compare(closed,folder("also-closed",[]))).toBe("NONE");
    expect(compare(rootOrganisationView(),folder("restricted",[person("editor","VIEW")]))).toBe("REDUCTION");
    expect(()=>compare(folder("restricted",[person("editor","VIEW")]),rootOrganisationView())).toThrow(/widen/);
  });
  it("document move authorization denies the wider target and reports true audience reduction",()=>{
    const source=folder("source",[person("editor")]);
    const wider=folder("wider",[person("editor"),person("outsider","VIEW")]);
    const denied=evaluateWorkspaceDocumentMove({actor:actor(graphFor(source,wider)),documentId:"document",newFolderId:"wider"});
    expect(denied.impact.outcome).toBe("DENIED_ACCESS_WIDENING");
    expect(denied.allowed).toBe(false);
    const reduced=evaluateWorkspaceDocumentMove({actor:actor(graphFor(wider,source)),documentId:"document",newFolderId:"source"});
    expect(reduced.impact).toMatchObject({outcome:"ALLOWED_ACCESS_REDUCTION",accessChange:"REDUCTION"});
  });
  it("does not reveal same-folder information to an actor without source document edit",()=>{
    const source=folder("source",[person("editor")]);
    const result=evaluateWorkspaceDocumentMove({actor:actor(graphFor(source,folder("destination",[person("editor")])),"outsider"),documentId:"document",newFolderId:"source"});
    expect(result.impact.outcome).toBe("DENIED_INSUFFICIENT_SOURCE_ACCESS");
    expect(result.allowed).toBe(false);
  });
  it("folder moves apply the same comparison to inherited subtree resources",()=>{
    const source=folder("source",[person("editor")]);
    const wider=folder("wider",[person("editor"),person("outsider","VIEW")]);
    const nested=folderNode({id:"nested",mode:Mode.INHERIT,grants:[],parentFolderId:source.id});
    const graph=graphFor(source,wider,[nested]);
    graph.documents.set("document",{id:"document",folderId:nested.id,accessInheritanceMode:Mode.INHERIT});
    expect(evaluateWorkspaceFolderMove({actor:actor(graph),folderId:nested.id,newParentId:wider.id}).impact.outcome).toBe("DENIED_ACCESS_WIDENING");
  });
});
