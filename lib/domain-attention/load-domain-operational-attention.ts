/**
 * SCE-DOMAIN-OPERATIONAL-ATTENTION-01 — canonical aggregator (live read model, no persistence).
 */

import type {
  DomainOperationalAttentionEvaluationContext,
  DomainOperationalAttentionItem,
} from "./types";
import { ensureProductionOperationalAttentionSourcesRegistered } from "./register-production-operational-attention-sources";
import { listRegisteredDomainOperationalAttentionSources } from "./operational-attention-registry";
import { sortDomainOperationalAttentionItems } from "./sort-operational-attention-items";
import { listTeamIdsWithTeamCommunicationView } from "@/lib/communication/team/team-communication-authorization-scope";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import {
  logSceHotfixLogin01Step,
  logSceHotfixLogin01StepDone,
  logSceHotfixLogin01StepFailed,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";

export type LoadDomainOperationalAttentionArgs = {
  tenantId: string;
  actorUserId: string;
  permissionKeys: ReadonlySet<string> | readonly string[];
  now?: Date;
};

export type LoadDomainOperationalAttentionResult = {
  items: DomainOperationalAttentionItem[];
  /** Sources that threw during evaluation (observable failure isolation). */
  failedSourceKeys: string[];
};

function permissionKeySet(keys: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  return keys instanceof Set ? keys : new Set(keys);
}

export async function loadDomainOperationalAttention(
  args: LoadDomainOperationalAttentionArgs,
): Promise<LoadDomainOperationalAttentionResult> {
  ensureProductionOperationalAttentionSourcesRegistered();

  const permissionKeys = permissionKeySet(args.permissionKeys);
  const sources = listRegisteredDomainOperationalAttentionSources();
  const needsCommunicationTeamScope = sources.some(
    (source) =>
      source.requiredPermissions.includes(PERMISSIONS.COMMUNICATION_TEAM_VIEW) &&
      source.requiredPermissions.every((key) => permissionKeys.has(key)),
  );
  // Start the single team-scope read now, but do not make independent club
  // event evaluation wait for it. Only sources requiring team communication
  // may consume that projection. A failure still rejects the whole read
  // rather than presenting an incomplete scope as an empty list.
  const communicationTeamIds = needsCommunicationTeamScope
    ? listTeamIdsWithTeamCommunicationView({
        tenantId: args.tenantId,
        userId: args.actorUserId,
      })
    : Promise.resolve(undefined);

  const ctx: DomainOperationalAttentionEvaluationContext = {
    tenantId: args.tenantId,
    userId: args.actorUserId,
    permissionKeys,
    now: args.now ?? new Date(),
  };

  const merged: DomainOperationalAttentionItem[] = [];
  const seenIds = new Set<string>();
  const failedSourceKeys: string[] = [];

  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01Step("operational-attention");
  }

  const sourceTraceKey: Record<string, string> = {
    spielbetrieb: "spielbetrieb",
    training: "training",
    events: "events",
  };

  const evaluationsPromise = Promise.all(
    sources.map(async (source) => {
      const sourceKey = source.domainKey;
      const traceStep = sourceTraceKey[sourceKey] ?? sourceKey;
      if (sceHotfixLogin01TraceEnabled()) {
        logSceHotfixLogin01Step(traceStep);
      }
      const hasRequiredPermissions = source.requiredPermissions.every((key) =>
        ctx.permissionKeys.has(key),
      );
      if (!hasRequiredPermissions) {
        if (sceHotfixLogin01TraceEnabled()) {
          logSceHotfixLogin01StepDone(traceStep);
        }
        return { sourceKey, items: [] as DomainOperationalAttentionItem[] };
      }

      // Do not catch a failed prerequisite as a degraded domain result;
      // the previous eager scope read also failed closed for the aggregate.
      const sourceCtx = source.requiredPermissions.includes(PERMISSIONS.COMMUNICATION_TEAM_VIEW)
        ? { ...ctx, communicationTeamIds: await communicationTeamIds }
        : ctx;
      try {
        const items = await source.evaluateAttention(sourceCtx);
        if (sceHotfixLogin01TraceEnabled()) {
          logSceHotfixLogin01StepDone(traceStep);
        }
        return { sourceKey, items };
      } catch (error) {
        if (sceHotfixLogin01TraceEnabled()) {
          logSceHotfixLogin01StepFailed(traceStep, error);
        }
        if (error instanceof Error && error.message.includes("Duplicate operational attention id")) {
          throw error;
        }
        if (error instanceof Error && error.message.includes("cross-tenant item")) {
          throw error;
        }
        failedSourceKeys.push(sourceKey);
        console.error(
          `[domain-operational-attention] source "${sourceKey}" evaluation failed`,
          error,
        );
        return { sourceKey, items: [] as DomainOperationalAttentionItem[] };
      }
    }),
  );
  // Attach both results immediately, including a failing scope even if no
  // scoped source reaches evaluation. All authorized results remain joined
  // and undergo the original cross-tenant/duplicate checks before disclosure.
  const [evaluations] = await Promise.all([evaluationsPromise, communicationTeamIds]);

  for (const { sourceKey, items } of evaluations) {
    for (const item of items) {
      if (item.tenantId !== ctx.tenantId) {
        throw new Error(
          `Operational attention source "${sourceKey}" returned cross-tenant item (${item.id}).`,
        );
      }
      if (seenIds.has(item.id)) {
        throw new Error(
          `Duplicate operational attention id "${item.id}" from source "${sourceKey}".`,
        );
      }
      seenIds.add(item.id);
      merged.push(item);
    }
  }

  if (sceHotfixLogin01TraceEnabled()) {
    logSceHotfixLogin01StepDone("operational-attention");
  }

  return {
    items: sortDomainOperationalAttentionItems(merged),
    failedSourceKeys,
  };
}
