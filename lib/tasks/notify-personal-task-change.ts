/** CR083: invalidation only; never transmit task content, tenant or user identifiers.
 * The receiving personal dashboard must re-read its own authenticated snapshot.
 */
export const PERSONAL_TASK_CHANGE_CHANNEL = "sce-personal-task-change-v1";

export function notifyPersonalTaskChange(): void {
  if (typeof window === "undefined") return;
  try {
    const sender = new BroadcastChannel(PERSONAL_TASK_CHANGE_CHANNEL);
    try { sender.postMessage("changed"); } finally { sender.close(); }
  } catch {
    // Unsupported browsers still refresh on focus/visibility/return.
  }
}
