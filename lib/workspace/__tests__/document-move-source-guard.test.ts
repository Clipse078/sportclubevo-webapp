import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceDocumentStatus } from "@prisma/client";
import { WorkspaceMoveValidationError } from "@/lib/workspace/access/move-validation";
import type { WorkspaceActorContext } from "@/lib/workspace/access/workspace-authorization";

const mocks=vi.hoisted(()=>({findUnique:vi.fn(),findDuplicate:vi.fn(),findDestination:vi.fn(),updateMany:vi.fn(),transaction:vi.fn(),authorize:vi.fn(),audit:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{workspaceDocument:{findUnique:mocks.findUnique,findFirst:mocks.findDuplicate},workspaceFolder:{findFirst:mocks.findDestination},$transaction:mocks.transaction}}));
vi.mock("@/lib/workspace/access/document-move-authorization",()=>({assertWorkspaceDocumentMoveAllowed:mocks.authorize}));
vi.mock("@/lib/workspace/audit/workspace-audit-write",()=>({writeWorkspaceGovernanceAudit:mocks.audit}));
import { moveWorkspaceDocument } from "@/lib/workspace/document-move-service";

const document={id:"doc",tenantId:"tenant",folderId:"source",name:"test",status:WorkspaceDocumentStatus.ACTIVE,archivedAt:null,trashedAt:null};
const actorFor=(folderId:string|null, tenantId="tenant", userId="editor")=>({identity:{tenantId,userId},graph:{tenantId,documents:new Map([["doc",{folderId}]])}} as unknown as WorkspaceActorContext);
const input={tenantId:"tenant",actorUserId:"editor",actor:actorFor("source"),documentId:"doc",newFolderId:"target",expectedSourceFolderId:"source"};

describe("workspace document move stale source and audit guard",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.findUnique.mockResolvedValue(document);
    mocks.findDestination.mockResolvedValue({id:"target"});
    mocks.findDuplicate.mockResolvedValue(null);
    mocks.updateMany.mockResolvedValue({count:1});
    mocks.transaction.mockImplementation(async (fn:(tx:unknown)=>Promise<unknown>)=>fn({workspaceDocument:{updateMany:mocks.updateMany}}));
  });
  it("retains authorization, the observed source predicate and one audit event on success",async()=>{
    expect(await moveWorkspaceDocument(input)).toEqual({documentId:"doc",folderId:"target"});
    expect(mocks.authorize).toHaveBeenCalledWith({actor:input.actor,documentId:"doc",newFolderId:"target"});
    expect(mocks.updateMany).toHaveBeenCalledWith({where:{id:"doc",tenantId:"tenant",folderId:"source",status:WorkspaceDocumentStatus.ACTIVE,trashedAt:null,archivedAt:null},data:{folderId:"target",updatedByUserId:"editor"}});
    expect(mocks.audit).toHaveBeenCalledTimes(1);
    expect(mocks.audit).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({tenantId:"tenant",actorUserId:"editor",documentId:"doc",beforeJson:{folderId:"source"},afterJson:{folderId:"target"}}));
  });
  it("rejects a stale source before mutation, even if the file was already moved to the chosen target",async()=>{
    mocks.findUnique.mockResolvedValue({...document,folderId:"target"});
    await expect(moveWorkspaceDocument(input)).rejects.toMatchObject({code:"SOURCE_FOLDER_CHANGED"});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("rejects an authorization graph that no longer matches the requested source",async()=>{
    await expect(moveWorkspaceDocument({...input,actor:actorFor("other")})).rejects.toMatchObject({code:"SOURCE_FOLDER_CHANGED"});
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rejects a stale authorization source even when a legacy client omits the source precondition",async()=>{
    await expect(moveWorkspaceDocument({...input,actor:actorFor("old"),expectedSourceFolderId:undefined})).rejects.toMatchObject({code:"SOURCE_FOLDER_CHANGED"});
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("rejects foreign tenant or mismatched effective audit actor before resource lookup",async()=>{
    const mismatches=[
      actorFor("source","other-tenant"),
      {...input.actor,graph:{...input.actor.graph,tenantId:"other-tenant"}},
      actorFor("source","tenant","other-user"),
    ];
    for(const actor of mismatches)
      await expect(moveWorkspaceDocument({...input,actor})).rejects.toMatchObject({code:"TENANT_FORBIDDEN"});
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("fails closed before metadata lookup when the actor graph lacks the document",async()=>{
    const actor={...input.actor,graph:{...input.actor.graph,documents:new Map()}};
    await expect(moveWorkspaceDocument({...input,actor})).rejects.toMatchObject({code:"DOCUMENT_NOT_FOUND"});
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("rejects a concurrent change at the write predicate without recording success",async()=>{
    mocks.updateMany.mockResolvedValue({count:0});
    await expect(moveWorkspaceDocument(input)).rejects.toMatchObject({code:"SOURCE_FOLDER_CHANGED"});
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("still rejects access widening and duplicate names, and never audits rejected files",async()=>{
    mocks.authorize.mockImplementationOnce(()=>{throw new WorkspaceMoveValidationError("widening")});
    await expect(moveWorkspaceDocument(input)).rejects.toMatchObject({code:"MOVE_DENIED"});
    mocks.findDuplicate.mockResolvedValueOnce({id:"different"});
    await expect(moveWorkspaceDocument(input)).rejects.toMatchObject({code:"DUPLICATE_DOCUMENT_NAME"});
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("requires source edit authorization even for a single-file same-folder no-op",async()=>{
    mocks.authorize.mockImplementationOnce(()=>{throw new WorkspaceMoveValidationError("denied")});
    await expect(moveWorkspaceDocument({...input,newFolderId:"source",expectedSourceFolderId:undefined})).rejects.toMatchObject({code:"MOVE_DENIED"});
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("preserves the existing single-move contract when expected source is omitted, while guarding the observed source",async()=>{
    const single={...input,expectedSourceFolderId:undefined};
    expect(await moveWorkspaceDocument(single)).toEqual({documentId:"doc",folderId:"target"});
    expect(mocks.updateMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({folderId:"source"})}));
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });
});
