import { WorkspaceSearchPanel } from "@/components/admin/workspace/WorkspaceSearchPanel";
import { parseWorkspaceSearch, searchWorkspace } from "@/lib/workspace/search-workspace";
import { KnowledgeWorkspaceNav } from "@/components/admin/knowledge/KnowledgeWorkspaceNav";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { renderInitialRoute } from "@/components/sce/route-loading/InitialRouteContent";
import { SceModuleRouteLoading } from "@/components/sce/route-loading/SceModuleRouteLoading";
import { SCE_DASHBOARD_SEGMENT_LOADING_MODULE } from "@/lib/sce/route-module-loading";
import { startInitialRender } from "@/lib/sce/initial-render-budget";
import { readWorkspaceLifecycleRows } from "@/lib/workspace/lifecycle/read-lifecycle-rows";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import {
  resolveWorkspaceDocumentDirectLinkAccess,
  resolveWorkspaceDocumentVersionDirectLinkAccess,
} from "@/lib/workspace/document-link-access";
import { resolveWorkspaceActor } from "@/lib/workspace/access/actor-context";
import { buildWorkspaceReadWhere } from "@/lib/workspace/access/query-predicate";
import {
  canWorkspaceEdit,
  canWorkspaceManage,
} from "@/lib/workspace/access/workspace-authorization";
import { WorkspaceResourceType } from "@prisma/client";
import { getTranslations } from "next-intl/server";

import { DeleteFolderButton } from "@/app/(admin)/dashboard/workspace/DeleteFolderButton";
import { RestoreFolderButton } from "@/app/(admin)/dashboard/workspace/RestoreFolderButton";
import { WorkspaceClientShell } from "@/components/admin/workspace/WorkspaceClientShell";
import { WorkspaceFolderInspectorActions } from "@/components/admin/workspace/WorkspaceFolderInspectorActions";
import { WorkspaceHubClient } from "@/components/admin/workspace/WorkspaceHubClient";
import { WorkspaceCollaborationProvider } from "@/components/admin/workspace/WorkspaceCollaborationProvider";
import { WorkspaceFolderNavPanel } from "@/components/admin/workspace/WorkspaceFolderNavPanel";
import { WorkspaceActiveBrowseLayout } from "@/components/admin/workspace/WorkspaceActiveBrowseLayout";
import { WorkspaceNoFolderSelectedPanel } from "@/components/admin/workspace/WorkspaceNoFolderSelectedPanel";
import { WorkspaceEmptyInspectorPanel } from "@/components/admin/workspace/WorkspaceEmptyInspectorPanel";
import { WorkspaceLifecycleManagementPanel } from "@/components/admin/workspace/WorkspaceLifecycleManagementPanel";
import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  getArchivedWorkspaceDocuments,
  getArchivedWorkspaceFolders,
  getTrashedWorkspaceDocuments,
  getTrashedWorkspaceFolders,
  getWorkspaceFolderById,
  getWorkspaceFolderByIdIncludingLifecycle,
  getWorkspaceFolderTree,
} from "@/lib/workspace/queries";
import { listWorkspaceDocuments } from "@/lib/workspace/document-service";
import { enrichWorkspaceDocumentListWithCurrentVersionScan } from "@/lib/workspace/enrich-workspace-document-list-scan";
import { prepareWorkspaceFolderDocuments } from "@/lib/workspace/prepare-folder-documents";
import { enrichWorkspaceDocumentListWithAvailableActions } from "@/lib/workspace/command/enrich-document-list-available-actions";
import { TaskContextType } from "@prisma/client";
import { getTaskServiceContext } from "@/lib/tasks/server-context";
import { loadContextualTaskCreateView } from "@/lib/tasks/load-contextual-task-create-view";
import { resolveDocumentWorkflowCapabilities } from "@/lib/workspace/document-inspector/load-workspace-document-inspector";
import { WorkspaceDocumentInspectorSkeleton } from "@/components/admin/workspace/inspector/WorkspaceDocumentInspectorSkeleton";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { buildWorkspaceBreadcrumbs } from "@/lib/workspace/breadcrumbs";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";

// Only explicit selected-document routes need the preview/inspector graph.
type InspectorProps = Parameters<typeof import("@/components/admin/workspace/inspector/WorkspaceDocumentInspectorServer")["default"]>[0];
async function DeferredWorkspaceDocumentInspector(props: InspectorProps) {
  const { default: WorkspaceDocumentInspectorServer } = await import("@/components/admin/workspace/inspector/WorkspaceDocumentInspectorServer");
  return <WorkspaceDocumentInspectorServer {...props} />;
}
type DirectDocumentProps = Parameters<typeof import("@/components/admin/workspace/WorkspaceDirectDocumentPanel")["WorkspaceDirectDocumentPanel"]>[0];
async function DeferredWorkspaceDirectDocumentPanel(props: DirectDocumentProps) {
  const { WorkspaceDirectDocumentPanel } = await import("@/components/admin/workspace/WorkspaceDirectDocumentPanel");
  return <WorkspaceDirectDocumentPanel {...props} />;
}

type WorkspacePageProps = {
  searchParams?: Promise<{
    folder?: string;
    document?: string;
    version?: string;
    view?: string;
    hub?: string;
    q?: string;
    type?: string;
    sort?: string;
  }>;
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("de-CH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

async function WorkspacePageContent({
  searchParams,
}: WorkspacePageProps) {
  const [t, session] = await Promise.all([
    getTranslations("Workspace"),
    requireAnyPermission([
      PERMISSIONS.WORKSPACE_VIEW,
      PERMISSIONS.WORKSPACE_MANAGE,
    ]),
  ]);

  const tenantId = session.user?.activeTenantId;
  if (!tenantId) notFound();

  const params = (await searchParams) ?? {};
  const folderParam = params.folder?.trim() || null;
  const documentParam = params.document?.trim() || null;
  const versionParam = params.version?.trim() || null;
  const hubParam = params.hub?.trim() || "browse";
  const hubView =
    hubParam === "favorites" || hubParam === "recent" ? hubParam : "browse";
  const rawLifecycleView = params.view?.trim() || "active";
  const lifecycleView =
    rawLifecycleView === "archived" || rawLifecycleView === "trash"
      ? rawLifecycleView
      : "active";

  const sessionUserId = session.user?.id;
  const userId = session.user?.effectiveUserId ?? sessionUserId;
  if (!sessionUserId || !userId) notFound();

  const { platform, tenant: tenantPerms } = await getRequestEffectivePermissions(
    userId,
    tenantId,
  );
  const permissionKeys = [...platform, ...tenantPerms];
  const canManage = permissionKeys.includes(PERMISSIONS.WORKSPACE_MANAGE);
  const canDelete = permissionKeys.includes(PERMISSIONS.WORKSPACE_DELETE);
  if (!canManage && !permissionKeys.includes(PERMISSIONS.WORKSPACE_VIEW)) notFound();
  const [workspaceActor, contextTabs] = await Promise.all([
    resolveWorkspaceActor({ tenantId, userId, permissionKeys }),
    KnowledgeWorkspaceNav({ active: "files", permissionKeys }),
  ]);
  const readWhere = await buildWorkspaceReadWhere(workspaceActor);
  const search = parseWorkspaceSearch(params);
  if (search.q && lifecycleView === "active" && hubView === "browse") {
    let result: Awaited<ReturnType<typeof searchWorkspace>> | undefined;
    let failed = false;
    try { result = await searchWorkspace(search, tenantId, readWhere); }
    catch { failed = true; }
    return <PageShell fullWidth><SceWorkspaceChrome breadcrumbs={[{label:"Dashboard",href:"/dashboard"},{label:t("page.title")}]} contextTabs={contextTabs} header={{title:t("page.title")}}>
      <WorkspaceSearchPanel input={search} result={result} failed={failed}/>
    </SceWorkspaceChrome></PageShell>;
  }

  let selectedFolderId = folderParam;
  let initialSelectedDocumentId: string | null = null;
  let directLinkLifecycle: "ACTIVE" | "ARCHIVED" | "TRASHED" | null = null;

  const documentAccessCtx = {
    tenantId,
    userId,
    permissionKeys,
  };

  if (documentParam) {
    const linkAccess = await resolveWorkspaceDocumentDirectLinkAccess(
      documentAccessCtx,
      documentParam,
    );
    if (!linkAccess.allowed) notFound();

    if (versionParam) {
      const versionAccess = await resolveWorkspaceDocumentVersionDirectLinkAccess(
        documentAccessCtx,
        documentParam,
        versionParam,
      );
      if (!versionAccess.allowed) notFound();
    }

    directLinkLifecycle = linkAccess.lifecycle;
    selectedFolderId = linkAccess.folderId;
    initialSelectedDocumentId = linkAccess.documentId;
  }

  // Start the existing selected-folder read immediately; the same verified
  // result gates its document and scan read. No document query for a denied
  // folder, and no serial wait for unrelated tree/lifecycle requests.
  const selectedFolderRead = selectedFolderId && readWhere.folderIds.includes(selectedFolderId)
    ? directLinkLifecycle && directLinkLifecycle !== "ACTIVE"
      ? getWorkspaceFolderByIdIncludingLifecycle(tenantId, selectedFolderId, readWhere.folderIds)
      : getWorkspaceFolderById(tenantId, selectedFolderId, readWhere.folderIds)
    : Promise.resolve(null);
  const selectedFolderDocuments = prepareWorkspaceFolderDocuments({
    folder: selectedFolderRead,
    tenantId,
    authorizedDocumentIds: readWhere.documentIds,
  });

  const [folders, selectedFolder, archivedFolders, archivedDocuments, trashedFolders, trashedDocuments, preparedDocuments] =
    await Promise.all([
      getWorkspaceFolderTree(tenantId, readWhere.folderIds),
      selectedFolderRead,
      readWorkspaceLifecycleRows(lifecycleView, "archived", () => getArchivedWorkspaceFolders(tenantId, readWhere.folderIds)),
      readWorkspaceLifecycleRows(lifecycleView, "archived", () => getArchivedWorkspaceDocuments(tenantId, readWhere.documentIds)),
      readWorkspaceLifecycleRows(lifecycleView, "trash", () => getTrashedWorkspaceFolders(tenantId, readWhere.folderIds)),
      readWorkspaceLifecycleRows(lifecycleView, "trash", () => getTrashedWorkspaceDocuments(tenantId, readWhere.documentIds)),
      selectedFolderDocuments,
    ]);

  if (folderParam && !documentParam && !selectedFolder) notFound();
  const rootDocuments = !selectedFolder && !initialSelectedDocumentId && lifecycleView === "active" && hubView === "browse"
    ? (await listWorkspaceDocuments({tenantId, folderId: null, authorizedDocumentIds: readWhere.documentIds})).map(doc => ({
        id: doc.id, name: doc.name, updatedAt: doc.updatedAt.toISOString(),
        mimeType: doc.currentVersion?.mimeType ?? "", sizeBytes: doc.currentVersion?.sizeBytes ?? null,
      }))
    : [];

  // A direct authorized file may deliberately be visible even when its
  // parent folder is not. Preserve that existing narrow fallback, including
  // the same scan DTO attachment, rather than inventing folder access.
  const documentsWithScan = preparedDocuments ?? await enrichWorkspaceDocumentListWithCurrentVersionScan(
    tenantId,
    initialSelectedDocumentId && directLinkLifecycle === "ACTIVE" && readWhere.documentIds.includes(initialSelectedDocumentId)
      ? await listWorkspaceDocuments({tenantId,folderId:selectedFolderId,authorizedDocumentIds:[initialSelectedDocumentId]})
      : [],
  );

  const documentsWithAcl = documentsWithScan.map((doc) => ({
    ...doc,
    canManageAccess: canWorkspaceManage(workspaceActor, {
      resourceType: WorkspaceResourceType.DOCUMENT,
      documentId: doc.id,
    }),
    canEditDocument: canWorkspaceEdit(workspaceActor, {
      resourceType: WorkspaceResourceType.DOCUMENT,
      documentId: doc.id,
    }),
  }));

  const selectedDocWorkflowCapabilities = initialSelectedDocumentId
    ? await resolveDocumentWorkflowCapabilities(initialSelectedDocumentId)
    : { canCreateTask: false, canCreateRequirement: false };

  const workflowByDocumentId = new Map<
    string,
    { canCreateTask: boolean; canCreateRequirement: boolean }
  >();
  if (initialSelectedDocumentId) {
    workflowByDocumentId.set(
      initialSelectedDocumentId,
      selectedDocWorkflowCapabilities,
    );
  }

  const documents = enrichWorkspaceDocumentListWithAvailableActions({
    actor: workspaceActor,
    tenantCanDelete: canDelete,
    documents: documentsWithAcl,
    workflowByDocumentId,
  });

  const canUploadSelectedFolder =
    selectedFolder != null &&
    canWorkspaceEdit(workspaceActor, {
      resourceType: WorkspaceResourceType.FOLDER,
      folderId: selectedFolder.id,
    });

  const canManageFolderAccess =
    selectedFolder != null &&
    canWorkspaceManage(workspaceActor, {
      resourceType: WorkspaceResourceType.FOLDER,
      folderId: selectedFolder.id,
    });

  const folderPath = selectedFolder
    ? buildWorkspaceBreadcrumbs(folders, selectedFolder.id)
    : [];

  const tenantContext = initialSelectedDocumentId ? await getActiveTenant() : null;
  const workspaceLocale = tenantContext?.locale ?? "de-CH";
  const workspaceTimeZone = tenantContext?.timezone ?? "Europe/Zurich";

  const inspectorDocument =
    initialSelectedDocumentId != null
      ? documents.find((d) => d.id === initialSelectedDocumentId) ?? null
      : null;

  const documentWorkflowCapabilities = selectedDocWorkflowCapabilities;

  let documentTaskCreateDialogProps = null;
  if (inspectorDocument && documentWorkflowCapabilities.canCreateTask) {
    const taskCtx = await getTaskServiceContext();
    if (taskCtx) {
      const createView = await loadContextualTaskCreateView(
        taskCtx,
        TaskContextType.DOCUMENT,
        inspectorDocument.id,
        workspaceLocale,
        workspaceTimeZone,
      );
      if (createView?.canCreate) {
        documentTaskCreateDialogProps = {
          contextType: createView.contextType,
          contextId: createView.contextId,
          presentation: createView.presentation,
          orgUnitOptions: createView.orgUnitOptions,
          timeZone: createView.timeZone,
          tenantWideVisibility: createView.tenantWideVisibility,
        };
      }
    }
  }

  const documentInspectorSlot =
    inspectorDocument != null ? (
      <Suspense fallback={<WorkspaceDocumentInspectorSkeleton />}>
        <DeferredWorkspaceDocumentInspector
          tenantId={tenantId}
          document={inspectorDocument}
          folderName={selectedFolder?.name ?? ""}
          locale={workspaceLocale}
          timeZone={workspaceTimeZone}
          tenantCanDelete={canDelete}
        />
      </Suspense>
    ) : null;

  return (
    <PageShell fullWidth>
      <SceWorkspaceChrome
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: t("page.title") },
        ]}
        contextTabs={contextTabs}
        header={{
          title: t("page.title"),
        }}
      >
      {lifecycleView === "active" && hubView === "browse" && <WorkspaceSearchPanel input={search}/>}
      <WorkspaceCollaborationProvider
        key={JSON.stringify([tenantId, sessionUserId, userId])}
        scope={{ tenantId, actorUserId: userId }} activeTab={hubView}>

      {directLinkLifecycle && directLinkLifecycle !== "ACTIVE" ? (
        <p className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text-2)]">
          {t("lifecycleBanner.label", {
            state:
              directLinkLifecycle === "ARCHIVED"
                ? t("lifecycleBanner.archived")
                : t("lifecycleBanner.trashed"),
          })}
        </p>
      ) : null}

      {lifecycleView === "active" && hubView !== "browse" ? (
        <WorkspaceHubClient tab={hubView} />
      ) : null}

      {lifecycleView !== "active" ? (
        <WorkspaceLifecycleManagementPanel
          view={lifecycleView}
          canDelete={canDelete}
          folders={(lifecycleView === "archived" ? archivedFolders : trashedFolders).map(
            (f) => ({
              id: f.id,
              name: f.name,
              kind: "folder" as const,
              archivedAt: f.archivedAt,
              trashedAt:
                "trashedAt" in f && typeof f.trashedAt === "string"
                  ? f.trashedAt
                  : null,
            }),
          )}
          documents={(lifecycleView === "archived" ? archivedDocuments : trashedDocuments).map(
            (d) => ({
              id: d.id,
              name: d.name,
              kind: "document" as const,
            }),
          )}
        />
      ) : hubView === "browse" ? (
        selectedFolder ? (
          <WorkspaceClientShell
            resizableLayout
            navSlot={
              <WorkspaceFolderNavPanel
                folders={folders}
                selectedFolderId={selectedFolder.id}
                canManage={canManage}
              />
            }
            navDrawerTitle={t("folders.panelTitle")}
            documents={documents}
            initialSelectedDocumentId={initialSelectedDocumentId}
            folderId={selectedFolder.id}
            folderName={selectedFolder.name}
            folderDescription={selectedFolder.description}
            folderCreatedAt={selectedFolder.createdAt}
            folderUpdatedAt={selectedFolder.updatedAt}
            folderPath={folderPath}
            canManage={canManage}
            canUpload={canUploadSelectedFolder}
            canCreateFolder={canUploadSelectedFolder}
            canManageFolderAccess={canManageFolderAccess}
            canDelete={canDelete}
            lifecycleView={lifecycleView}
            folderTree={folders}
            documentInspectorSlot={documentInspectorSlot}
            documentWorkflowCapabilities={documentWorkflowCapabilities}
            documentTaskCreateDialogProps={documentTaskCreateDialogProps}
            folderManagementSlot={
              canManage ? (
                <WorkspaceFolderInspectorActions
                  folderId={selectedFolder.id}
                  folderName={selectedFolder.name}
                  currentParentId={selectedFolder.parentId ?? null}
                  folders={folders}
                  canDelete={canDelete}
                />
              ) : undefined
            }
          />
        ) : inspectorDocument && directLinkLifecycle === "ACTIVE" ? (
          <DeferredWorkspaceDirectDocumentPanel tenantId={tenantId} document={inspectorDocument} locale={workspaceLocale} timeZone={workspaceTimeZone}/>
        ) : (
          <WorkspaceActiveBrowseLayout
            nav={
              <WorkspaceFolderNavPanel
                folders={folders}
                selectedFolderId={null}
                canManage={canManage}
              />
            }
            navDrawerTitle={t("folders.panelTitle")}
            hasInspectorContext={false}
            main={
              <WorkspaceNoFolderSelectedPanel
                folders={folders}
                documents={rootDocuments}
                canManage={canManage}
              />
            }
            inspector={<WorkspaceEmptyInspectorPanel />}
          />
        )
      ) : null}
      </WorkspaceCollaborationProvider>

      {lifecycleView === "active" && archivedFolders.length > 0 ? (
        <section className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] px-5 py-4">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              {t("archivedFolders.sectionTitle")}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-2)]">
              {t("archivedFolders.sectionDescription")}
            </p>
          </div>

          <div className="divide-y divide-[var(--border)]">
            {archivedFolders.map((folder) => (
              <div
                key={folder.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--text)]">
                    {folder.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-2)]">
                    {t("archivedFolders.archivedAtLabel", {
                      date: formatDate(folder.archivedAt),
                    })}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <RestoreFolderButton
                    folderId={folder.id}
                    folderName={folder.name}
                  />
                  {canDelete ? (
                    <DeleteFolderButton
                      folderId={folder.id}
                      folderName={folder.name}
                    />
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      </SceWorkspaceChrome>
    </PageShell>
  );
}


/** Isolate only the index from the neutral parent automatic reveal. Nested
 * audit/governance routes and their loading behavior remain where they were.
 * The same neutral skeleton is still shown for a slow, authenticated request. */
export default async function WorkspacePage(props: WorkspacePageProps) {
  const { view, deadline } = startInitialRender(() => WorkspacePageContent(props));
  return renderInitialRoute(view, deadline,
    <SceModuleRouteLoading module={SCE_DASHBOARD_SEGMENT_LOADING_MODULE} />);
}
