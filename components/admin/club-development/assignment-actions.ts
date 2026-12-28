"use server";

import { auth } from "@/auth";
import { getTaskServiceContext } from "@/lib/tasks/server-context";
import { loadTaskWorkspace } from "@/lib/tasks/workspace-service";

export async function loadRowAssignees(id: string) {
  const session = await auth();
  if (!session?.user || session.user.isImpersonating || typeof id !== "string" || !id || id.length > 128) return null;
  const ctx = await getTaskServiceContext();
  if (!ctx) return null;
  const { capabilities, task } = await loadTaskWorkspace(ctx, id, "de-CH", "Europe/Zurich", { canDeletePermanently: false });
  if (!capabilities.canAssign) return null;
  return task.assignees.map(({ userId, firstName, lastName, displayName, imageUrl }) =>
    ({ userId, firstName, lastName, displayName, imageUrl, email: "" }));
}
