// Keep each blocking download small on connections shared with the hydration scripts.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const ordered = [];
const desktopUnits = new Set();
// A minimum-width rem query is monotonic. Keep each original nested query
// intact; the outer link just avoids blocking narrower initial viewports.
const desktopMin = node => node.type === "atrule" && node.name === "media" &&
  /^\(min-width:(?:[4-9]\d|[1-9]\d{2,})rem\)$/.test(node.params);
const measure = css => gzipSync(css).length;
for (const name of ["globals", "warm-layout", "status-colors"]) {
  const from = path.resolve("app", name + ".css");
  const { css } = await postcss([tailwind({ optimize: { minify: true } })])
    .process(await readFile(from, "utf8"), { from });
  const rules = postcss.parse(css, { from }).nodes;
  // Only reopen the named utilities layer. Anonymous layers, nested rules,
  // media groups and the global layer declaration must remain indivisible.
  const units = [];
  for (const rule of rules) {
    if (rule.type === "atrule" && rule.name === "layer" && rule.params === "utilities" && rule.nodes) {
      let group = [];
      let size = 0;
      let desktop = false;
      const flush = () => {
        if (!group.length) return;
        const unit = "@layer utilities{" + group.join("") + "}";
        units.push(unit);
        if (desktop) desktopUnits.add(unit);
        group = [];
        size = 0;
      };
      for (const child of rule.nodes) {
        const value = child.toString();
        const nextDesktop = desktopMin(child);
        if (group.length && desktop !== nextDesktop) flush();
        desktop = nextDesktop;
        group.push(value);
        size += value.length;
        // Keep a consecutive desktop run indivisible for the media link.
        if (!desktop && size >= 4500) flush();
      }
      flush();
    } else {
      units.push(rule.toString() + (rule.type === "atrule" && !rule.nodes ? ";" : ""));
    }
  }
  const serialized = units.join("");
  const normalize = value => value.replaceAll("}@layer utilities{", "");
  if (normalize(serialized).replace(/\s+/g,"") !== normalize(css).replace(/\s+/g,"")) {
    throw new Error("Stylesheet serialization changed " + name);
  }
  ordered.push(...units);
}

// Preserve exact source order. Select one substantial consecutive run of
// desktop-only utility queries, then balance four critical downloads around
// it. The stylesheet remains ordered for every matching viewport; browsers
// can fetch the nonmatching link without holding mobile first paint.
const split = (units, count) => {
  const parts = [];
  let start = 0;
  for (let remaining = count; remaining > 1 && units.length - start >= remaining; remaining--) {
    const bytes = end => measure(units.slice(start, end).join(""));
    const target = bytes(units.length) / remaining;
    let lo = start + 1;
    let hi = units.length - remaining + 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (bytes(mid) < target) lo = mid + 1;
      else hi = mid;
    }
    if (lo > start + 1 && Math.abs(bytes(lo - 1) - target) < Math.abs(bytes(lo) - target)) lo--;
    parts.push({css:units.slice(start,lo).join("")});
    start = lo;
  }
  if (start < units.length) parts.push({css:units.slice(start).join("")});
  return parts;
};
const largest = ordered.reduce((best,unit,index)=>desktopUnits.has(unit)&&measure(unit)>(best.bytes??0)
  ? {index,bytes:measure(unit)} : best,{});
const parts = largest.bytes >= 4000 && largest.index > 0 && largest.index < ordered.length-1
  ? [...split(ordered.slice(0,largest.index),2),
     {css:ordered[largest.index],media:"(min-width:40rem)"},
     ...split(ordered.slice(largest.index+1),2)]
  : split(ordered,4);
if(parts.map(part=>part.css).join("")!==ordered.join(""))throw new Error("Root stylesheet order changed");

await mkdir("public/sce-styles", { recursive: true });
await mkdir("generated", { recursive: true });
const urls = [];
for (const {css,media} of parts) {
  const hash = createHash("sha256").update(css).digest("hex").slice(0, 24);
  const url = "/sce-styles/" + hash + ".css";
  await writeFile("public" + url, css);
  urls.push(media?{href:url,media}:{href:url});
  console.log("Root CSS", url, measure(css), "gzip bytes",media??"all viewports");
}
await writeFile("generated/root-styles.ts", "export const rootStyles: {href:string;media?:string}[] = " + JSON.stringify(urls) + ";\n");
