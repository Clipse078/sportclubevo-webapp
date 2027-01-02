"use client";

import { Menu, PanelRightClose, PanelRightOpen } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { WorkspaceDialogLoading } from "../WorkspaceDialogLoading";
import {
  clampWorkspaceInspectorWidth,
  clampWorkspaceNavWidth,
  persistWorkspaceInspectorOpen,
  persistWorkspaceInspectorWidth,
  persistWorkspaceNavWidth,
  readStoredWorkspaceInspectorWidth,
  readStoredWorkspaceNavWidth,
} from "@/lib/workspace/ui/workspace-pane-preferences";

import { WorkspacePaneResizeHandle } from "./WorkspacePaneResizeHandle";

// The regular folder list has no open overlay. Load the same canonical sheet
// only on actual drawer/inspector intent, not with initial folder hydration.
const loadSheet = () => import("@/components/ui/Sheet").then(module => ({default: module.Sheet}));
const Sheet = lazy(loadSheet);
function warmSheet() { void loadSheet().catch(() => undefined); }

type WorkspaceThreePaneLayoutProps = {
  nav: ReactNode;
  main: ReactNode;
  inspector: ReactNode;
  /** When false, inspector slot is hidden but selection may remain. */
  inspectorOpen: boolean;
  onInspectorOpenChange: (open: boolean) => void;
  /** Nav drawer for narrow viewports. */
  navDrawerTitle: string;
};

export function WorkspaceThreePaneLayout({
  nav,
  main,
  inspector,
  inspectorOpen,
  onInspectorOpenChange,
  navDrawerTitle,
}: WorkspaceThreePaneLayoutProps) {
  const t = useTranslations("Workspace.layout");
  const [navWidth, setNavWidth] = useState(() => readStoredWorkspaceNavWidth());
  const [inspectorWidth, setInspectorWidth] = useState(() =>
    readStoredWorkspaceInspectorWidth(),
  );
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [isLg, setIsLg] = useState(true);
  const [isXl, setIsXl] = useState(true);

  useEffect(() => {
    const lgQuery = window.matchMedia("(min-width: 1024px)");
    const xlQuery = window.matchMedia("(min-width: 1280px)");
    const sync = () => {
      setIsLg(lgQuery.matches);
      setIsXl(xlQuery.matches);
      // An abandoned phone drawer must not reopen after a desktop resize.
      if (lgQuery.matches) setNavDrawerOpen(false);
    };
    sync();
    lgQuery.addEventListener("change", sync);
    xlQuery.addEventListener("change", sync);
    return () => {
      lgQuery.removeEventListener("change", sync);
      xlQuery.removeEventListener("change", sync);
    };
  }, []);

  const persistNav = useCallback((width: number) => {
    persistWorkspaceNavWidth(width);
  }, []);

  const persistInspector = useCallback((width: number) => {
    persistWorkspaceInspectorWidth(width);
  }, []);

  function toggleInspector() {
    const next = !inspectorOpen;
    onInspectorOpenChange(next);
    persistWorkspaceInspectorOpen(next);
  }

  function closeInspectorSheet() {
    onInspectorOpenChange(false);
    persistWorkspaceInspectorOpen(false);
  }

  const showInlineInspector = isXl && inspectorOpen;
  const showInspectorSheet = !isXl && inspectorOpen;
  // A viewport-independent SSR snapshot must never force desktop columns
  // onto a mobile first paint. CSS media queries own the geometry; JS only
  // chooses inline inspector vs sheet and persists the user-adjusted widths.
  const gridStyle = {
    "--workspace-nav-width": `${navWidth}px`,
    "--workspace-inspector-width": `${inspectorWidth}px`,
  } as CSSProperties;
  const gridClass = [
    "grid grid-cols-1 gap-0 lg:grid-cols-[var(--workspace-nav-width)_8px_minmax(0,1fr)]",
    showInlineInspector ? "xl:grid-cols-[var(--workspace-nav-width)_8px_minmax(0,1fr)_8px_var(--workspace-inspector-width)]" : "",
  ].join(" ");

  return (
    <div className="min-h-[620px]">
      <div className="mb-2 flex items-center gap-2 lg:hidden">
        <button
          type="button"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
          onPointerEnter={warmSheet}
          onFocus={warmSheet}
          onClick={() => setNavDrawerOpen(true)}
          aria-label={t("openNavDrawer")}
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
          {t("foldersShort")}
        </button>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
          onPointerEnter={warmSheet}
          onFocus={warmSheet}
          onClick={() => {
            onInspectorOpenChange(true);
            persistWorkspaceInspectorOpen(true);
          }}
          aria-label={t("openInspector")}
          aria-pressed={inspectorOpen}
        >
          {inspectorOpen ? (
            <PanelRightClose className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
          )}
          {t("detailsShort")}
        </button>
      </div>

      <div
        className={gridClass}
        style={gridStyle}
        data-testid="workspace-three-pane-layout"
      >
        <aside
          className="hidden min-h-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] lg:flex"
        >
          {/* The server snapshot retains desktop geometry. After hydration the
              hidden rail must not mount a second folder tree beside its drawer. */}
          {isLg ? nav : null}
        </aside>

        <WorkspacePaneResizeHandle
          label={t("resizeNav")}
          visibleFrom="lg"
          onResizeDelta={(delta) => setNavWidth((w) => clampWorkspaceNavWidth(w + delta))}
          onResizeEnd={() => {
            setNavWidth((w) => {
              persistNav(w);
              return w;
            });
          }}
        />

        <div className="min-w-0 lg:col-span-1">{main}</div>

        {isXl && showInlineInspector ? (
          <>
            <WorkspacePaneResizeHandle
              label={t("resizeInspector")}
              invertDelta
              onResizeDelta={(delta) => {
                setInspectorWidth((w) => clampWorkspaceInspectorWidth(w + delta));
              }}
              onResizeEnd={() => {
                setInspectorWidth((w) => {
                  persistInspector(w);
                  return w;
                });
              }}
            />
            <aside
              className="hidden min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] xl:flex"
              data-testid="workspace-inspector-pane"
            >
              <div className="flex shrink-0 items-center justify-end border-b border-[var(--border)] px-3 py-2">
                <button
                  type="button"
                  onClick={toggleInspector}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
                  aria-label={t("closeInspector")}
                >
                  <PanelRightClose className="h-4 w-4" aria-hidden="true" />
                  {t("closeInspector")}
                </button>
              </div>
              {inspector}
            </aside>
          </>
        ) : null}

      </div>

      {showInspectorSheet ? (
        <Suspense fallback={<WorkspaceDialogLoading />}><Sheet
          open={showInspectorSheet}
          onClose={closeInspectorSheet}
          title={t("inspectorSheetTitle")}
        >
          <div className="-mx-6 -my-5 min-h-[50vh]">{inspector}</div>
        </Sheet></Suspense>
      ) : null}

      {!isLg && navDrawerOpen ? (
        <Suspense fallback={<WorkspaceDialogLoading />}><Sheet open={true} onClose={() => setNavDrawerOpen(false)} title={navDrawerTitle}>
          <div className="-mx-6 -my-5">{nav}</div>
        </Sheet></Suspense>
      ) : null}
    </div>
  );
}
