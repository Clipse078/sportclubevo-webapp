import { auth } from "@/auth";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requirePermission } from "@/lib/permissions/require-permission";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { listEligibleTaskAssignees } from "@/lib/tasks/queries";
import {
  loadTaskOrgUnitMutationOptions,
  resolveTaskOrgUnitPresentationBatch,
} from "@/lib/tasks/task-org-options";
import { formatTaskOrgUnitListLabel } from "@/lib/tasks/management-labels";
import { getTaskServiceContext } from "@/lib/tasks/server-context";
import { buildTaskManagementHref, resolveTaskManagementQuery } from "@/lib/tasks/management-navigation";
import { hasTaskPermission } from "@/lib/tasks/visibility";
import { loadTaskWorkspace } from "@/lib/tasks/workspace-service";
import { TaskForbiddenError, TaskNotFoundError } from "@/lib/tasks/errors";
import { parseTaskWorkspaceReturnTo } from "@/lib/tasks/task-navigation";
import { resolveTaskReturnPath, personalTaskReturnLabel } from "@/lib/tasks/personal-task-return";
import {
  CD_TASK_WORKSPACE_COPY,
  isSprintWorkspaceReturnPath,
} from "@/lib/club-development/product-copy";

export async function loadTaskWorkspacePageData(taskId: string, searchParams: Record<string, string | undefined>) {
  await requirePermission(PERMISSIONS.TASKS_VIEW);

  const [ctx, session] = await Promise.all([getTaskServiceContext(), auth()]);
  const tenant = await getActiveTenant();
  const currentUserId = session?.user?.id;
  if (!ctx || !currentUserId) {
    return { kind: "unauthorized" as const };
  }

  const tenantWideVisibility =
    hasTaskPermission(ctx, PERMISSIONS.TASKS_VIEW_ALL) ||
    hasTaskPermission(ctx, PERMISSIONS.TASKS_MANAGE);

  const query = resolveTaskManagementQuery(searchParams, tenantWideVisibility);
  const requestedReturn = parseTaskWorkspaceReturnTo(searchParams);
  // Only the exact legacy overview destination maps to the canonical club tree.
  const fromDevelopment = requestedReturn === "/vereinsleitung/strategie-und-ziele?ansicht=ziele"
    || requestedReturn === "/vereinsleitung/club-entwicklung";
  const returnTo = fromDevelopment
    ? "/vereinsleitung/club-entwicklung"
    : resolveTaskReturnPath(requestedReturn);
  const backHref =
    returnTo ??
    buildTaskManagementHref("/dashboard/aufgaben", {}, query, {
      tenantWideVisibility,
    });
  const returnContextLabel = fromDevelopment ? null : isSprintWorkspaceReturnPath(returnTo)
    ? CD_TASK_WORKSPACE_COPY.returnToImplementationPhase
    : returnTo
      ? personalTaskReturnLabel(returnTo) ?? "Zurück"
      : null;

  const locale = tenant?.locale ?? "de-CH";
  const timeZone = tenant?.timezone ?? "Europe/Zurich";

  const resolver = createEffectivePermissionResolver(prisma);
  const canDeletePermanently = await resolver.hasTenantDeletionAuthority({
    userId: currentUserId,
    permission: PERMISSIONS.TASKS_DELETE,
    tenantId: ctx.tenantId,
  });

  try {
    const [bundle, assigneeOptions, orgUnitOptions] = await Promise.all([
      loadTaskWorkspace(ctx, taskId, locale, timeZone, { canDeletePermanently, privateReferenceMembership: session?.user ? ownAccountMembershipScope(session.user) : null }),
      listEligibleTaskAssignees(ctx.tenantId),
      loadTaskOrgUnitMutationOptions(ctx),
    ]);

    const orgPresentation = bundle.task.orgUnitId
      ? await resolveTaskOrgUnitPresentationBatch(ctx.tenantId, [bundle.task.orgUnitId])
      : new Map();
    const orgMeta = bundle.task.orgUnitId
      ? orgPresentation.get(bundle.task.orgUnitId)
      : null;
    const orgUnitDisplayLabel = formatTaskOrgUnitListLabel({
      orgUnitId: bundle.task.orgUnitId,
      orgUnitLabel: orgMeta
        ? orgMeta.archived
          ? `${orgMeta.label} · Archiviert`
          : orgMeta.label
        : null,
      visibilityScope: bundle.task.visibilityScope,
    });

    return {
      kind: "ok" as const,
      bundle: session?.user && !session.user.isImpersonating &&
        (!session.user.effectiveUserId || session.user.effectiveUserId === currentUserId) &&
        (!session.user.actorUserId || session.user.actorUserId === currentUserId)
        ? bundle : { ...bundle, capabilities: { ...bundle.capabilities, canEditTitle: false } },
      assigneeOptions,
      orgUnitOptions,
      orgUnitDisplayLabel,
      locale,
      timeZone,
      backHref,
      returnContextLabel,
      currentUserId,
    };
  } catch (error) {
    if (error instanceof TaskNotFoundError || error instanceof TaskForbiddenError) {
      return { kind: "not_found" as const };
    }
    throw error;
  }
}
