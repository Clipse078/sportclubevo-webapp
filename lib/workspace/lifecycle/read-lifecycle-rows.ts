/** Keep lifecycle-specific reads out of the active workspace browse path.
 * The caller still owns the authorized tenant/resource predicates. Never cache,
 * bypass, or change any requested archive/trash read. */
export function readWorkspaceLifecycleRows<T>(
  view: "active" | "archived" | "trash",
  requestedView: "archived" | "trash",
  read: () => Promise<T[]>,
): Promise<T[]> {
  return view === requestedView ? read() : Promise.resolve([]);
}
