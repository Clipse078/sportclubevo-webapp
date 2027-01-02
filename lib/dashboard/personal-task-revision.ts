import { createHash } from "node:crypto";
import type { LiveDashboardPersonalTaskSnapshot } from "./live-personal-task-snapshot";

/** Hash only the exact authorized, visible projection; never send task data
 * to another account or embed session, tenant or user IDs in a change signal. */
export function personalTaskRevision(snapshot: LiveDashboardPersonalTaskSnapshot): string | null {
  if(!snapshot.authorized || snapshot.count===null) return null;
  if(snapshot.revision) return snapshot.revision;
  return createHash("sha256").update(JSON.stringify([
    snapshot.count,snapshot.urgency,snapshot.preview,
  ])).digest("hex");
}
