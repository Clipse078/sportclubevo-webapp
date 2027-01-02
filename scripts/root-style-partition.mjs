// The production build isolates up to two desktop runs when narrow blocking costs fall.
// Additional hover-only links still block on narrow hybrid/mouse viewports.
export const ROOT_STYLE_BUILD_OPTIONS = Object.freeze({
  minimumConditionalBytes: 4000,
  criticalTargetBytes: 22000,
  maximumConditionalLinks: 1,
  desktopSplitMinimum: 2000,
});

// Keep original stylesheet order and only defer links whose nested media is
// guaranteed not to apply to a narrower viewport.
export function isolatedMedia(node) {
  if (node.type !== "atrule" || node.name !== "media") return undefined;
  const query = node.params.replace(/\s+/g, "");
  if (/^\((?:min-width:|width>=)(?:[4-9]\d|[1-9]\d{2,})rem\)$/.test(query)) {
    return "(min-width:40rem)";
  }
  const px = /^\((?:min-width:|width>=)(\d+)px\)$/.exec(query);
  if (px && Number(px[1]) >= 640) return "(min-width:640px)";
  // The entire hover-loop block is explicitly desktop pointer-only.
  const clauses = query.split("and");
  if (clauses.length === 3 &&
    (clauses.includes("(min-width:40rem)") || clauses.includes("(width>=40rem)")) &&
    clauses.includes("(any-hover:hover)") && clauses.includes("(prefers-reduced-motion:no-preference)")) {
    return "(min-width:40rem) and (any-hover:hover) and (prefers-reduced-motion:no-preference)";
  }
  // Pointer hover rules cannot influence the initial touch-only paint.
  // Keep the exact feature query (not a width guess) for hybrid devices.
  if (query === "(hover:hover)") return "(hover:hover)";
  if (query === "print") return "print";
  return undefined;
}

function balancedSplit(units, count, measure, criticalTargetBytes) {
  const parts = [];
  const cssOf = (start, end) => units.slice(start, end).map(unit => unit.css).join("");
  // The balanced cut is a soft estimate because indivisible rule groups may
  // straddle an equal-byte boundary. Enforce the actual cap for any splittable
  // fragment, keeping a single oversized CSS rule intact rather than altering
  // its syntax, layer, selector or cascade.
  function emitBounded(start, end) {
    const css = cssOf(start, end);
    if (end - start === 1 || measure(css) <= criticalTargetBytes) {
      parts.push({ css });
      return;
    }
    let lo = start + 1;
    let hi = end - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measure(cssOf(start, mid)) <= criticalTargetBytes) lo = mid;
      else hi = mid - 1;
    }
    emitBounded(start, lo);
    emitBounded(lo, end);
  }
  let start = 0;
  for (let remaining = count; remaining > 1 && units.length - start >= remaining; remaining--) {
    const bytes = end => measure(units.slice(start, end).map(u => u.css).join(""));
    const target = bytes(units.length) / remaining;
    let lo = start + 1;
    let hi = units.length - remaining + 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (bytes(mid) < target) lo = mid + 1;
      else hi = mid;
    }
    if (lo > start + 1 && Math.abs(bytes(lo - 1) - target) < Math.abs(bytes(lo) - target)) lo--;
    emitBounded(start, lo);
    start = lo;
  }
  if (start < units.length) emitBounded(start, units.length);
  return parts;
}

/** Preserve cascade order. Isolate up to two substantial conditional runs.
 * Prefer width/print guarantees over a pure hover link: a narrow viewport
 * can still have a fine pointer (hybrid or resized desktop). Coalesce the
 * intervening blocking ranges to reduce connection contention and redundant
 * gzip dictionaries. The larger range may split when it exceeds 18k gzip.
 * Both matching and nonmatching viewports retain every rule in source order. */
export function partitionRootStyles(units, measure, { minimumConditionalBytes = 1400, criticalTargetBytes = 18000, maximumConditionalLinks = 2, desktopSplitMinimum } = {}) {
  const runs = [];
  for (let start = 0; start < units.length;) {
    const media = units[start].media;
    let end = start + 1;
    while (end < units.length && units[end].media === media) end++;
    if (media) {
      const css = units.slice(start, end).map(u => u.css).join("");
      runs.push({ start, end, media, css, bytes: measure(css) });
    }
    start = end;
  }
  const selected = runs.filter(run => run.bytes >= minimumConditionalBytes)
    .sort((a,b) => Number(a.media === "(hover:hover)") - Number(b.media === "(hover:hover)") || b.bytes - a.bytes || a.start - b.start)
    .slice(0, maximumConditionalLinks).sort((a,b) => a.start - b.start);
  const parts = [];
  const appendCritical = (start, end) => {
    if (end <= start) return;
    const range = units.slice(start, end);
    const count = Math.min(range.length, Math.max(1, Math.ceil(measure(range.map(u=>u.css).join("")) / criticalTargetBytes)));
    parts.push(...balancedSplit(range, count, measure, criticalTargetBytes));
  };
  let start = 0;
  for (const run of selected) {
    appendCritical(start, run.start);
    parts.push({css: run.css, media: run.media});
    start = run.end;
  }
  appendCritical(start, units.length);
  if (parts.map(part=>part.css).join("") !== units.map(unit=>unit.css).join("")) {
    throw new Error("Root stylesheet order changed");
  }
  // A second desktop-only run is useful only if both adjacent ranges still
  // fit into the original narrow connection slots. Compare real gzip sizes
  // including the extra dictionary, never assume byte counts are additive.
  if (desktopSplitMinimum && selected.length === 1) {
    const extra = runs.filter(run => run !== selected[0] &&
      run.media.startsWith("(min-width:") && run.bytes >= desktopSplitMinimum)
      .sort((a,b) => b.bytes - a.bytes)[0];
    if (extra) {
      const candidate = partitionRootStyles(units, measure, {
        minimumConditionalBytes: desktopSplitMinimum,
        maximumConditionalLinks: 2, criticalTargetBytes,
      });
      const blocking = list => list.filter(part => !part.media);
      const sizes = list => blocking(list).map(part => measure(part.css));
      const before = sizes(parts);
      const after = sizes(candidate);
      const total = values => values.reduce((sum, bytes) => sum + bytes, 0);
      if (candidate.some(part => part.media === extra.media && part.css === extra.css) &&
          candidate.some(part => part.media === selected[0].media && part.css === selected[0].css) &&
          after.length <= before.length && Math.max(0,...after) <= Math.max(0,...before) &&
          total(after) + 1024 <= total(before)) return candidate;
    }
  }
  return parts;
}
