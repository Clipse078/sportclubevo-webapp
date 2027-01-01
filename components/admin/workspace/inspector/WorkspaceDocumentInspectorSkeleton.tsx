export function WorkspaceDocumentInspectorSkeleton() {
  return (
    <div className="animate-pulse space-y-4 px-4 py-5" data-testid="workspace-document-inspector-skeleton">
      <div className="h-4 w-3/4 rounded bg-[var(--surface-2)]" />
      <div className="h-32 rounded-xl bg-[var(--surface-2)]" />
      <div className="h-3 w-full rounded bg-[var(--surface-2)]" />
      <div className="h-3 w-2/3 rounded bg-[var(--surface-2)]" />
    </div>
  );
}
