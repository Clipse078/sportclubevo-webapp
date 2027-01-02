import { conflict, type Busy } from "@/lib/training/activity-availability";

type Window = Pick<Busy, "start" | "end">;
type Occupation = Window & { kind: Busy["reason"]; resourceId: string };
type Booking = {
  tenantId: string;
  activityId: string;
  revision: string;
  groupIds: readonly string[];
  occupations: readonly Occupation[];
};

const invalid = () => new Error("Platzsperre und Belegungen erneut prüfen.");
function validWindow(value: Window) {
  return Number.isSafeInteger(value.start) && Number.isSafeInteger(value.end) && value.start < value.end;
}

/**
 * Internal, read-only planning helper. The caller must supply the complete,
 * authorised, current resource snapshot including buffers, related pitch
 * sections and other closures. No change, notification or permission grant.
 * An alternative here changes only the pitch, never the booked times.
 */
export function previewPitchClosure(
  tenantId: string,
  closure: Window & { tenantId: string; pitchId: string },
  bookings: readonly Booking[],
  proposed: readonly { activityId: string; revision: string; pitchId: string }[],
  allowedPitchIds: ReadonlySet<string>,
) {
  if (!tenantId || closure.tenantId !== tenantId || !validWindow(closure) ||
      !closure.pitchId || !allowedPitchIds.has(closure.pitchId)) throw invalid();
  const affected = new Set<string>();
  const known = new Set<string>();
  for (const booking of bookings) {
    if (booking.tenantId !== tenantId || !booking.activityId || !booking.revision ||
        known.has(booking.activityId) || !booking.occupations.length ||
        booking.groupIds.some(id => !id)) throw invalid();
    known.add(booking.activityId);
    for (const use of booking.occupations) {
      if (!validWindow(use) || !use.resourceId || !["pitch","room","people","team"].includes(use.kind)) throw invalid();
      if (use.kind === "pitch" && use.resourceId === closure.pitchId &&
          conflict([{ ...closure, reason: "pitch" }], use.start, use.end)) affected.add(booking.activityId);
    }
  }
  const moves = new Map(proposed.map(move => [move.activityId, move]));
  if (moves.size !== proposed.length || proposed.some(move => !affected.has(move.activityId) ||
      !move.pitchId || !allowedPitchIds.has(move.pitchId) || move.pitchId === closure.pitchId)) throw invalid();
  const byResource = new Map<string, { activityId: string; use: Occupation }[]>();
  const groups = new Set<string>();
  const conflicts = new Map<string, Set<Busy["reason"]>>();
  function mark(id: string, reason: Busy["reason"]) {
    if (!affected.has(id)) return;
    const reasons = conflicts.get(id) ?? new Set<Busy["reason"]>();
    reasons.add(reason);
    conflicts.set(id, reasons);
  }
  for (const booking of bookings) {
    const id = booking.activityId;
    const move = moves.get(id);
    if (move && move.revision !== booking.revision) throw invalid();
    if (affected.has(id)) {
      if (!booking.groupIds.length) throw invalid();
      for (const group of booking.groupIds) groups.add(group);
      if (!move) mark(id, "pitch");
    }
    for (const original of booking.occupations) {
      const use = move && original.kind === "pitch" && original.resourceId === closure.pitchId &&
        conflict([{ ...closure, reason: "pitch" }], original.start, original.end)
        ? { ...original, resourceId: move.pitchId } : original;
      const key = JSON.stringify([use.kind, use.resourceId]);
      const list = byResource.get(key) ?? [];
      list.push({ activityId:id, use });
      byResource.set(key, list);
    }
  }
  // Scan the final proposed schedule as one batch. Independent per-move
  // queries miss two activities choosing the same free replacement.
  for (const list of byResource.values()) {
    list.sort((a,b) => a.use.start - b.use.start);
    for (let i=0; i<list.length; i++) {
      const a=list[i];
      for (let j=i+1; j<list.length && list[j].use.start<a.use.end; j++) {
        const b=list[j];
        if (a.activityId === b.activityId) continue;
        mark(a.activityId, a.use.kind);
        mark(b.activityId, b.use.kind);
      }
    }
  }
  return {
    affected: [...affected].sort().map(activityId => ({
      activityId, proposedPitchId: moves.get(activityId)?.pitchId ?? null,
      conflicts: [...(conflicts.get(activityId) ?? [])].sort(),
    })),
    groupIds: [...groups].sort(),
    requiresRecheck: true as const,
  };
}
