import "server-only";
import { prisma } from "@/lib/db/prisma";
import { hasSponsorAudience } from "@/lib/communication/preferences/publication-purpose";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import { parseTargetGroupRuleJson } from "./rule-document";

export const MAX_SAVED_TARGET_GROUP_NESTING_DEPTH = 10;
const MAX_GROUPS_PER_CHECK = 512;
export const UNSUPPORTED_SAVED_AUDIENCE = "Gespeicherte Zielgruppe prüfen. Verschachtelte Sponsor-Zielgruppen sind noch nicht für die Kommunikation freigegeben.";

export function savedAudienceIds(audience: unknown): string[] {
  if (!audience || typeof audience !== "object") return [];
  const components = (audience as { components?: unknown }).components;
  if (!Array.isArray(components)) return [];
  const ids = new Set<string>();
  for (const component of components) {
    const refs = component?.savedTargetGroupIds;
    if (Array.isArray(refs)) for (const ref of refs) {
      if (typeof ref === "string" && ref.trim()) ids.add(ref.trim());
    }
  }
  return [...ids];
}

export function groupEditorReadOnly(ruleJson:unknown):boolean {
  const parsed=parseTargetGroupRuleJson(ruleJson);
  if (parsed.audience) {
    const c=parsed.audience.components[0];
    return savedAudienceIds(parsed.audience).length>0 || parsed.audience.components.length>1 ||
      !!c?.dynamicRule && (c.dynamicRule.type!=="intersection" ||
        c.dynamicRule.clauses.some(clause=>!["orgUnitIds","teamIds","roleKeys"].includes(clause.type)));
  }
  const rule=parsed.resolverClause;
  if (!rule) return false;
  const supported = (type:string)=>["orgUnitIds","teamIds","personIds"].includes(type);
  return rule.type==="union" ? rule.clauses.some(c=>!supported(c.type)) : !supported(rule.type);
}

/** A saved group cannot introduce a separate domain behind the actor's
 * original audience authorisation. Domain materialisation applies only to
 * the top-level specification; nested domain rules are not yet supported. */
export function savedRuleContainsRestrictedAudience(ruleJson: unknown): boolean {
  if (ruleJson == null) return false;
  const parsed = parseTargetGroupRuleJson(ruleJson);
  if (parsed.schemaVersion === null) return true;
  if (!parsed.audience) return false;
  if (!Array.isArray(parsed.audience.components)) return true;
  if (hasSponsorAudience(parsed.audience)) return true;
  try {
    const error = validateCommunicationAudienceSpec(parsed.audience);
    if (error && !(parsed.audience.components.length===1 && error.endsWith("audience component must specify at least one selector"))) return true;
  } catch { return true; }
  const invalidList = (list:unknown)=>list!==undefined && (!Array.isArray(list) || list.length>500 || list.some(id=>typeof id!=="string" || !id || id.trim()!==id));
  const invalidStructural=(selectors:unknown)=>{
    if (selectors==null) return false;
    if (typeof selectors!=="object" || Array.isArray(selectors)) return true;
    const fields=selectors as Record<string,unknown>;
    return ["orgUnitIds","teamIds","roleIds","roleKeys"].some(key=>invalidList(fields[key]));
  };
  return invalidStructural(parsed.structuralExclusion) || parsed.audience.components.some(component =>
    !component || typeof component !== "object" || !!component.domainAudience ||
    invalidStructural(component.structural) || invalidList(component.savedTargetGroupIds),
  );
}

/** Resolve a bounded graph once per tenant and caller batch. Unknown, inactive,
 * malformed, cyclic or over-budget branches are excluded, not materialised.
 * Never load members, people, sponsor identifiers or contact details. */
export async function restrictedSavedAudienceIds(
  tenantId: string,
  rootIds: readonly string[],
  options: {allowInactive?:boolean} = {},
): Promise<Set<string>> {
  const roots = [...new Set(rootIds)];
  if (!roots.length) return new Set();
  if (roots.length > MAX_GROUPS_PER_CHECK) return new Set(roots);
  const graph = new Map<string, { restricted: boolean; childIds: string[] }>();
  let frontier = roots;
  for (let depth = 0; frontier.length && depth < MAX_SAVED_TARGET_GROUP_NESTING_DEPTH; depth++) {
    if (frontier.length + graph.size > MAX_GROUPS_PER_CHECK) return new Set(roots);
    const rows = await prisma.targetGroup.findMany({
      where: { tenantId, id: { in: frontier } },
      select: { id: true, status: true, ruleJson: true },
    });
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const id of frontier) {
      const row = byId.get(id);
      graph.set(id, !row || (!options.allowInactive && row.status !== "ACTIVE") || savedRuleContainsRestrictedAudience(row.ruleJson)
        ? { restricted: true, childIds: [] }
        : { restricted: false, childIds: savedAudienceIds(parseTargetGroupRuleJson(row.ruleJson).audience) });
    }
    frontier = [...new Set(frontier.flatMap(id => graph.get(id)!.childIds))].filter(id => !graph.has(id));
  }
  // Check each path (not just each node once): a DAG shared across roots can
  // exceed the maximum nesting depth from one root but not another.
  const isRestricted = (id: string, seen: Set<string>, budget: { remaining: number }): boolean => {
    if (--budget.remaining < 0) return true;
    if (seen.size >= MAX_SAVED_TARGET_GROUP_NESTING_DEPTH || seen.has(id)) return true;
    const node = graph.get(id);
    if (!node || node.restricted) return true;
    const next = new Set(seen).add(id);
    return node.childIds.some(child => isRestricted(child, next, budget));
  };
  return new Set(roots.filter(id => isRestricted(id, new Set(), { remaining: MAX_GROUPS_PER_CHECK * 2 })));
}

export async function hasRestrictedSavedAudience(tenantId: string, audience: unknown, options?:{allowInactive?:boolean}): Promise<boolean> {
  return (await restrictedSavedAudienceIds(tenantId, savedAudienceIds(audience),options)).size > 0;
}
