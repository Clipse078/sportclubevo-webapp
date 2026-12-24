import type { SceSelectorItem } from "@/lib/sce/list-selector/types";

export type SceSelectorSourcePage = {
  items: SceSelectorItem[];
  hasMore: boolean;
  nextCursor: string | null;
};

export function sceSelectorDecodeOffset(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const parsed = Number.parseInt(cursor, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function sceSelectorPageFromFetched(
  items: SceSelectorItem[],
  limit: number,
  offset: number,
): SceSelectorSourcePage {
  const hasMore = items.length > limit;
  const pageItems = hasMore ? items.slice(0, limit) : items;
  return {
    items: pageItems,
    hasMore,
    nextCursor: hasMore ? String(offset + limit) : null,
  };
}

export function mergeSceSelectorResultGroups(
  existing: readonly { type: SceSelectorItem["type"]; heading: string; items: SceSelectorItem[]; hasMore?: boolean; nextCursor?: string | null }[],
  incoming: readonly { type: SceSelectorItem["type"]; heading: string; items: SceSelectorItem[]; hasMore?: boolean; nextCursor?: string | null }[],
): Array<{
  type: SceSelectorItem["type"];
  heading: string;
  items: SceSelectorItem[];
  hasMore?: boolean;
  nextCursor?: string | null;
}> {
  const groups = new Map<SceSelectorItem["type"], {
    heading: string;
    items: Map<string, SceSelectorItem>;
    hasMore?: boolean;
    nextCursor?: string | null;
  }>();
  for (const group of [...existing, ...incoming]) {
    const bucket = groups.get(group.type) ?? {
      heading: group.heading,
      items: new Map<string, SceSelectorItem>(),
    };
    for (const item of group.items) {
      if (item.type !== group.type) continue;
      // A repeated unlocked copy must never re-enable a restricted row.
      if (!bucket.items.has(item.id) || item.disabled) bucket.items.set(item.id, item);
    }
    groups.set(group.type, { ...bucket, hasMore: group.hasMore, nextCursor: group.nextCursor });
  }
  return [...groups].map(([type, { items, ...meta }]) => ({
    type, ...meta, items: [...items.values()],
  }));
}
