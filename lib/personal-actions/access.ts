/**
 * AUFGABEN-05-UI — cheap module / navigation capability (no full inbox load).
 */

import { prisma } from "@/lib/db/prisma";
import { getRenderLinkedPerson, readRenderLinkedPerson } from "@/lib/people/render-linked-person";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { canAccessRequirementManagementFromKeys } from "@/lib/requirements/access";

export type PersonalActionsModuleCapabilities = {
  /** User may open Task Center management views (tasks.view). */
  taskManagement: boolean;
  /** User may open Anforderungen management (requirements.* management permissions). */
  requirementManagement: boolean;
  /** User may use the personal Meine Aufgaben inbox (tasks and/or participation). */
  personalInbox: boolean;
  /** Aufgaben nav + route entry (task management and/or participation domain). */
  moduleAccess: boolean;
};

/**
 * Lightweight participation-domain capability: linked person who is a guardian
 * and/or active squad player in the tenant. Does not load attendance obligations.
 */
export async function resolvePersonalParticipationNavCapabilityUncached(args: {
  tenantId: string;
  userId: string;
}): Promise<boolean> {
  return (await readRenderLinkedPerson(prisma, args.tenantId, args.userId)).capable;
}

export async function resolvePersonalParticipationNavCapability(args: {
  tenantId: string;
  userId: string;
}): Promise<boolean> {
  return (await getRenderLinkedPerson(args.tenantId, args.userId)).capable;
}

/** User has at least one open Requirement obligation they may respond to (bounded count). */
export async function resolvePersonalRequirementNavCapability(args: {
  tenantId: string;
  userId: string;
}): Promise<boolean> {
  // Shell-only requests do not need the requirement eligibility graph.
  const { countOpenRequirementObligationsForUser } = await import("./sources/requirement-obligations");
  const count = await countOpenRequirementObligationsForUser(args.tenantId, args.userId);
  return count > 0;
}

export function resolvePersonalActionsModuleCapabilities(input: {
  tenantId: string;
  userId: string;
  permissionKeys: readonly string[];
  participationNavCapable: boolean;
  requirementRecipientCapable: boolean;
}): PersonalActionsModuleCapabilities {
  // Navigation needs the exact module key only. Row authorization stays in the task service.
  const taskManagement = input.permissionKeys.includes(PERMISSIONS.TASKS_VIEW);
  const requirementManagement = canAccessRequirementManagementFromKeys(input.permissionKeys);
  const personalInbox =
    taskManagement || input.participationNavCapable || input.requirementRecipientCapable;
  const moduleAccess = personalInbox || requirementManagement;

  return {
    taskManagement,
    requirementManagement,
    personalInbox,
    moduleAccess,
  };
}

export async function loadPersonalActionsModuleCapabilities(args: {
  tenantId: string;
  userId: string;
  permissionKeys?: readonly string[];
}): Promise<PersonalActionsModuleCapabilities & { permissionKeys: string[] }> {
  let permissionKeys: string[];
  if (args.permissionKeys) {
    permissionKeys = [...args.permissionKeys];
  } else {
    const { platform, tenant } = await getRequestEffectivePermissions(
      args.userId,
      args.tenantId,
    );
    permissionKeys = [...platform, ...tenant];
  }

  // tasks.view alone already implies both inbox and module access. Neither
  // participation nor recipient eligibility is returned or needed in this
  // case. Avoid their extra scope/obligation reads on dashboard, quick-access
  // and inbox entry; the actual source loaders still authorize every row.
  if (permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) {
    return {
      permissionKeys,
      ...resolvePersonalActionsModuleCapabilities({
        ...args,
        permissionKeys,
        participationNavCapable: false,
        requirementRecipientCapable: false,
      }),
    };
  }

  const [participationNavCapable, requirementRecipientCapable] = await Promise.all([
    resolvePersonalParticipationNavCapability({
      tenantId: args.tenantId,
      userId: args.userId,
    }),
    resolvePersonalRequirementNavCapability({
      tenantId: args.tenantId,
      userId: args.userId,
    }),
  ]);

  return {
    permissionKeys,
    ...resolvePersonalActionsModuleCapabilities({
      tenantId: args.tenantId,
      userId: args.userId,
      permissionKeys,
      participationNavCapable,
      requirementRecipientCapable,
    }),
  };
}
