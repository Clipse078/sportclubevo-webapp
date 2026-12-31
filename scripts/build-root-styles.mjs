// Keep each blocking download small on connections shared with the hydration scripts.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const ordered = [];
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
      for (const child of rule.nodes) {
        const value = child.toString();
        group.push(value);
        size += value.length;
        if (size >= 4500) {
          units.push("@layer utilities{" + group.join("") + "}");
          group = [];
          size = 0;
        }
      }
      if (group.length) units.push("@layer utilities{" + group.join("") + "}");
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

// Leave two of the six HTTP/1.1 connection slots for shell and route CSS.
// Balance by compressed size, since arbitrary utilities compress differently
// from component selectors. No runtime sniffing or device-specific CSS.
const parts = [];
let start = 0;
for (let remaining = 4; remaining > 1 && ordered.length - start >= remaining; remaining--) {
  const bytes = (end) => measure(ordered.slice(start, end).join(""));
  const target = bytes(ordered.length) / remaining;
  let lo = start + 1;
  let hi = ordered.length - remaining + 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (bytes(mid) < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo > start + 1 && Math.abs(bytes(lo - 1) - target) < Math.abs(bytes(lo) - target)) lo--;
  parts.push(ordered.slice(start, lo).join(""));
  start = lo;
}
parts.push(ordered.slice(start).join(""));

await mkdir("public/sce-styles", { recursive: true });
await mkdir("generated", { recursive: true });
const urls = [];
for (const css of parts) {
  const hash = createHash("sha256").update(css).digest("hex").slice(0, 24);
  const url = "/sce-styles/" + hash + ".css";
  await writeFile("public" + url, css);
  urls.push(url);
  console.log("Root CSS", url, measure(css), "gzip bytes");
}
await writeFile("generated/root-styles.ts", "export const rootStyles: string[] = " + JSON.stringify(urls) + ";\n");
