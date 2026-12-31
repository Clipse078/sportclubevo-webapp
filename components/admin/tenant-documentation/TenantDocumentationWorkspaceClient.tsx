"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Pencil, Plus } from "lucide-react";

import { TenantDocumentationArchivRestoreButton } from "@/components/admin/tenant-documentation/TenantDocumentationArchivRestoreButton";
import { TenantDocumentationPageActionsMenu } from "@/components/admin/tenant-documentation/TenantDocumentationPageActionsMenu";
import { TenantDocumentationVersionHistoryButton } from "@/components/admin/tenant-documentation/TenantDocumentationVersionHistoryButton";
import { TENANT_DOCUMENTATION_PAPIERKORB_PATH } from "@/lib/tenant-documentation/sce-tenant-documentation-handoff";
import { TENANT_DOCUMENTATION_READ_CONTENT_CLASS } from "@/components/admin/tenant-documentation/tenant-documentation-content-styles";
import {
  TENANT_DOCUMENTATION_MAIN_CANVAS_CLASS,
  TENANT_DOCUMENTATION_SIDEBAR_CLASS,
  TENANT_DOCUMENTATION_WORKSPACE_ROOT_CLASS,
} from "@/lib/tenant-documentation/tenant-documentation-visual-styles";
import { DOCUMENTATION_PAGE_TEMPLATES, type DocumentationPageTemplateId } from "@/lib/tenant-documentation/page-templates";
import type { RichTextValue } from "@/lib/cms/rich-text";
import type { TenantDocumentationPageLifecycleState } from "@/lib/tenant-documentation/page-lifecycle";

const TenantDocumentationEditPanel = dynamic(
  () =>
    import("@/components/admin/tenant-documentation/TenantDocumentationEditPanel").then(
      (mod) => mod.TenantDocumentationEditPanel,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[320px] rounded-lg border border-[var(--border)] bg-white px-6 py-4 text-sm text-[var(--muted)]">
        Editor wird geladen…
      </div>
    ),
  },
);

export type PageTreeNode = {
  id: string;
  title: string;
  slug: string;
  parentId: string | null;
  sortOrder: number;
  children: PageTreeNode[];
  canView: boolean;
};

type SearchHit = {
  pageId: string;
  title: string;
  snippet: string;
};

type Props = {
  pageId: string;
  spaceId: string;
  pageTitle: string;
  spaceTitle: string;
  breadcrumb: string[];
  publishedHtml: string | null;
  publishedMeta: string | null;
  canEdit: boolean;
  initialEdit?: boolean;
  canPublish: boolean;
  canCreatePages: boolean;
  canManage: boolean;
  displayName: string;
  publishedContent: RichTextValue | null;
  lifecycleState: TenantDocumentationPageLifecycleState;
  visibilitySummary: {
    inheritedLabel: string;
    effectiveLabel: string;
    hasExplicit: boolean;
  };
  versionView?: {
    versionId: string;
    versionNumber: number;
    isCurrent: boolean;
  } | null;
};

function TreeNodes({
  nodes,
  activePageId,
  depth = 0,
  canCreatePages,
  onCreateChild,
}: {
  nodes: PageTreeNode[];
  activePageId: string;
  depth?: number;
  canCreatePages: boolean;
  onCreateChild: (parentId: string, button: HTMLButtonElement) => void;
}) {
  return (
    <ul className={depth > 0 && depth < 4 ? "ml-3 border-l border-[var(--border)] pl-2" : ""}>
      {nodes.map((node) => (
        <li key={node.id} className="py-0.5">
          <div className="flex items-center gap-1">
            <Link
              href={`/dashboard/dokumentation/p/${node.id}`}
              prefetch={false}
              aria-current={node.id === activePageId ? "page" : undefined}
              className={`flex min-h-11 min-w-0 flex-1 items-center rounded-lg px-2 py-1 text-sm [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] ${
                node.id === activePageId
                  ? "bg-[var(--surface)] font-semibold text-[var(--sce-primary)] shadow-sm ring-1 ring-inset ring-[var(--border)]"
                  : "text-[var(--sce-color-text-secondary)] hover:bg-[var(--sce-color-surface-hover)]"
              }`}
            >
              {node.title}
            </Link>
            {canCreatePages ? (
              <button
                type="button"
                title="Unterseite erstellen"
                aria-label={"Unterseite erstellen für " + node.title}
                className="grid size-11 shrink-0 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] text-xs text-[var(--muted)] hover:bg-[var(--surface-2)]"
                onClick={event => onCreateChild(node.id, event.currentTarget)}
              >
                <Plus size={16} aria-hidden />
              </button>
            ) : null}
          </div>
          {node.children.length > 0 ? (
            <TreeNodes
              nodes={node.children}
              activePageId={activePageId}
              depth={depth + 1}
              canCreatePages={canCreatePages}
              onCreateChild={onCreateChild}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function TenantDocumentationWorkspaceClient(props: Props) {
  return <DocumentationPage key={props.pageId} {...props} />;
}

function DocumentationPage(props: Props) {
  const router = useRouter();
  const [publishError, setPublishError] = useState(false);
  const [mode, setMode] = useState<"read" | "edit">(props.initialEdit && props.canEdit && props.lifecycleState === "ACTIVE" && !props.versionView ? "edit" : "read");
  const [publishing, setPublishing] = useState(false);
  const [tree, setTree] = useState<PageTreeNode[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [creating, setCreating] = useState(false);

  const lifecycleBlocksEditing =
    props.lifecycleState === "ARCHIVED" || props.lifecycleState === "TRASHED";
  const readOnlyVersion = Boolean(props.versionView);

  const [navigationOpen, setNavigationOpen] = useState(false);
  const [treeError, setTreeError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [searchState, setSearchState] = useState<"loading" | "error" | "ready">("loading");
  const [draft, setDraft] = useState<{ parentId: string | null; title: string; templateId: DocumentationPageTemplateId } | null>(null);
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const searching = searchQuery.trim().length >= 2;

  useEffect(() => {
    const request = new AbortController();
    void fetch("/api/tenant-documentation/spaces/" + encodeURIComponent(props.spaceId) + "/tree", { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const payload = await response.json();
        if (!Array.isArray(payload.tree)) throw new Error();
        if (!request.signal.aborted) setTree(payload.tree);
      })
      .catch(() => { if (!request.signal.aborted) setTreeError(true); });
    return () => request.abort();
  }, [props.spaceId, props.pageId, retry]);

  function search(value: string) {
    setSearchQuery(value);
    setSearchState("loading");
    setSearchHits([]);
  }

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      void fetch("/api/tenant-documentation/search?q=" + encodeURIComponent(q), { signal: request.signal })
        .then(async response => {
          if (!response.ok) throw new Error();
          const payload = await response.json();
          if (!Array.isArray(payload.hits)) throw new Error();
          if (!request.signal.aborted) {
            setSearchHits(payload.hits);
            setSearchState("ready");
          }
        })
        .catch(() => { if (!request.signal.aborted) setSearchState("error"); });
    }, 250);
    return () => { request.abort(); window.clearTimeout(timer); };
  }, [searchQuery]);

  function startPage(parentId: string | null, button: HTMLButtonElement) {
    if (!props.canCreatePages || draft) return;
    trigger.current = button;
    setError("");
    setDraft({ parentId, title: "", templateId: "blank" });
  }

  function cancelPage() {
    if (creating) return;
    setDraft(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function createPage() {
    if (!props.canCreatePages || creating || !draft?.title.trim()) return;
    setCreating(true);
    setError("");
    try {
      const res = await fetch("/api/tenant-documentation/spaces/" + encodeURIComponent(props.spaceId) + "/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: draft.title.trim(), parentId: draft.parentId, ...(draft.templateId === "blank" ? {} : {templateId: draft.templateId}) }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.page?.id) throw new Error();
      router.push("/dashboard/dokumentation/p/" + encodeURIComponent(payload.page.id) + "?edit=1");
      setDraft(null);
    } catch {
      setError("Seite konnte nicht erstellt werden. Bitte erneut versuchen.");
    } finally {
      setCreating(false);
    }
  }

  async function publish() {
    setPublishError(false);
    setPublishing(true);
    try {
      const response = await fetch(`/api/tenant-documentation/pages/${props.pageId}/publish`, {
        method: "POST",
      });
      if (!response.ok || !(await response.json())?.id) throw new Error();
      router.push("/dashboard/dokumentation/p/" + encodeURIComponent(props.pageId));
      router.refresh();
    } catch {
      setPublishError(true);
    } finally {
      setPublishing(false);
    }
  }

  function handleLifecycleRedirect(redirectHref: string) {
    router.push(redirectHref);
  }

  return (
    <div
      className={TENANT_DOCUMENTATION_WORKSPACE_ROOT_CLASS}
      data-testid="tenant-documentation-workspace"
    >
      <aside className={TENANT_DOCUMENTATION_SIDEBAR_CLASS} aria-label="Dokumentation">
        <button type="button" className="flex min-h-11 w-full items-center gap-2 font-semibold md:hidden"
          aria-expanded={navigationOpen} aria-controls="doc-pages" onClick={() => setNavigationOpen(!navigationOpen)}>
          <BookOpen size={18} aria-hidden /> Seiten und Suche
          <ChevronDown size={18} aria-hidden className={navigationOpen ? "ml-auto rotate-180" : "ml-auto"} />
        </button>
        <div id="doc-pages" className={navigationOpen ? "block" : "hidden md:block"}>
          <div className="mb-3 flex min-h-11 items-center justify-between gap-2">
            <strong className="text-sm [overflow-wrap:anywhere]">{props.spaceTitle}</strong>
            {props.canCreatePages && !draft && (
              <button type="button" onClick={event => startPage(null, event.currentTarget)}
                className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl bg-[var(--sce-primary)] px-3 text-sm font-semibold text-white">
                <Plus size={16} aria-hidden /> Seite erstellen
              </button>
            )}
          </div>
          {props.canCreatePages && draft && (
            <form className="mb-4 grid gap-2 rounded-xl border border-[var(--border)] bg-white p-3 text-sm"
              onSubmit={event => {event.preventDefault(); void createPage();}}
              onKeyDown={event => { if (event.key === "Escape") cancelPage(); }}>
              <label htmlFor="doc-title">{draft.parentId ? "Titel der Unterseite" : "Titel der neuen Seite"}</label>
              <input id="doc-title" autoFocus required disabled={creating} value={draft.title}
                className="min-h-11 min-w-0 rounded-lg border border-[var(--border)] px-2 text-base"
                onChange={event => setDraft({...draft, title:event.target.value})} />
              <label htmlFor="doc-template">Seitenvorlage</label>
              <select id="doc-template" value={draft.templateId} disabled={creating}
                onChange={event => setDraft({...draft, templateId: event.target.value as DocumentationPageTemplateId})}
                className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-white px-2 text-base">
                {DOCUMENTATION_PAGE_TEMPLATES.map(template => <option key={template.id} value={template.id}>{template.label}</option>)}
              </select>
              {error && <p role="alert">{error}</p>}
              <div className="flex flex-wrap justify-end gap-3">
                <button type="button" disabled={creating} className="min-h-11" onClick={cancelPage}>Abbrechen</button>
                <button type="submit" className="min-h-11 font-semibold text-[var(--sce-primary)] disabled:opacity-50"
                  disabled={creating || !draft.title.trim()}>{creating ? "Erstellt …" : "Erstellen"}</button>
              </div>
            </form>
          )}
          <input type="search" value={searchQuery} onChange={event => search(event.target.value)}
            onKeyDown={event => { if (event.key === "Escape") search(""); }}
            aria-label="Seiten suchen" placeholder="Seiten suchen"
            className="mb-3 min-h-11 min-w-0 w-full focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] rounded-xl border border-[var(--border)] bg-white px-3 text-base" />
          {searching ? (
            <div className="text-sm">
              <p role="status" className="mb-2 text-xs text-[var(--muted)]">
                {searchState === "loading" ? "Suche läuft …" : searchState === "error" ? "Suche fehlgeschlagen." :
                  searchHits.length ? searchHits.length + " Treffer" : "Keine Seiten gefunden."}
              </p>
              {searchHits.map(hit => (
                <Link key={hit.pageId} prefetch={false} href={"/dashboard/dokumentation/p/" + encodeURIComponent(hit.pageId)}
                  onClick={() => search("")} className="mb-1 block min-h-11 rounded-xl p-2 hover:bg-white focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] [overflow-wrap:anywhere]">
                  <strong>{hit.title}</strong>
                  {hit.snippet && hit.snippet !== hit.title && <span className="line-clamp-2 text-xs text-[var(--muted)]">{hit.snippet}</span>}
                </Link>
              ))}
              <button className="min-h-11 text-[var(--sce-primary)]" type="button" onClick={() => search("")}>Zurück zu den Seiten</button>
            </div>
          ) : treeError ? (
            <button type="button" className="min-h-11 text-sm" onClick={() => {setTreeError(false); setRetry(n => n+1);}}>Seiten erneut laden</button>
          ) : (
            <TreeNodes nodes={tree} activePageId={props.pageId} canCreatePages={props.canCreatePages && !draft} onCreateChild={startPage} />
          )}
          {props.canManage && <div className="mt-4 flex flex-wrap gap-4 border-t border-[var(--border)] text-sm">
            <Link href="/dashboard/dokumentation/archiv" className="inline-flex min-h-11 items-center">Archiv</Link>
            <Link href={TENANT_DOCUMENTATION_PAPIERKORB_PATH} className="inline-flex min-h-11 items-center" data-testid="tenant-doc-papierkorb-link">Papierkorb</Link>
          </div>}
        </div>
      </aside>

      <main className={TENANT_DOCUMENTATION_MAIN_CANVAS_CLASS}>
        <header className="mb-5 border-b border-[var(--border)] pb-4 [overflow-wrap:anywhere]">
          <nav aria-label="Seitenpfad" className="mb-2 text-sm text-[var(--sce-color-text-muted)]">
            {props.breadcrumb.join(" › ")}
          </nav>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1
              className="min-w-0 text-2xl font-bold tracking-tight text-[var(--sce-color-text-primary)] lg:text-3xl"
              data-testid="workspace-page-title"
            >
              {props.pageTitle}
              {readOnlyVersion && props.versionView ? (
                <span className="ml-2 text-base font-normal text-[var(--muted)]">
                  (Version {props.versionView.versionNumber})
                </span>
              ) : null}
            </h1>
            {!readOnlyVersion ? (
              <div className="flex flex-wrap items-center gap-2">
                {props.canManage && !lifecycleBlocksEditing ? (
                  <TenantDocumentationPageActionsMenu
                    pageId={props.pageId}
                    pageTitle={props.pageTitle}
                    canManage={props.canManage}
                    onLifecycleAction={handleLifecycleRedirect}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </header>

        {props.lifecycleState === "ARCHIVED" ? (
          <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Diese Seite ist archiviert und erscheint nicht in der Seitennavigation.
          </p>
        ) : null}
        {props.lifecycleState === "TRASHED" ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            <p>Diese Seite befindet sich im Papierkorb.</p>
            {props.canManage ? (
              <TenantDocumentationArchivRestoreButton pageId={props.pageId} source="trash" />
            ) : null}
          </div>
        ) : null}

        {publishError && mode === "edit" && <p role="alert" className="mb-3 text-sm text-red-900">Veröffentlichung fehlgeschlagen. Bitte erneut versuchen.</p>}
        {mode === "read" ? (
          <>
            {props.publishedMeta ? (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-800">
                  <Check className="h-4 w-4" aria-hidden /> Veröffentlicht
                </span>
                <span className="text-[var(--muted)]">{props.publishedMeta}</span>
              </div>
            ) : (
              <div className="mb-3 text-sm text-[var(--muted)]">Noch nicht veröffentlicht</div>
            )}

            <div className="mb-5 flex flex-wrap items-center gap-2">
              {props.canEdit && !lifecycleBlocksEditing && !readOnlyVersion ? (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-1.5 text-sm hover:bg-[var(--surface-2)]"
                  onClick={() => setMode("edit")}
                >
                  <Pencil className="h-4 w-4" aria-hidden /> Bearbeiten
                </button>
              ) : null}
              <TenantDocumentationVersionHistoryButton pageId={props.pageId} />
            </div>

            <article
              className={TENANT_DOCUMENTATION_READ_CONTENT_CLASS}
              dangerouslySetInnerHTML={{
                __html: props.publishedHtml ?? "<p><em>Noch kein veröffentlichter Inhalt.</em></p>",
              }}
            />
          </>
        ) : (
          <TenantDocumentationEditPanel
            pageId={props.pageId}
            displayName={props.displayName}
            canEdit={props.canEdit}
            canPublish={props.canPublish}
            publishing={publishing}
            onPublish={() => void publish()}
            onLeaveReadMode={() => setMode("read")}
          />
        )}
      </main>
    </div>
  );
}
