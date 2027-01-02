// Balance critical CSS links on connections shared with hydration scripts.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { isolatedMedia, partitionRootStyles, ROOT_STYLE_BUILD_OPTIONS } from "./root-style-partition.mjs";
import { optimizeCompanionRootStyle } from "./root-style-companion.mjs";

const ordered = [];
const measure = css => gzipSync(css).length;
for (const name of ["globals", "warm-layout", "status-colors"]) {
  const from = path.resolve("app", name + ".css");
  const compiled = await postcss([tailwind({ optimize: { minify: true } })])
    .process(await readFile(from, "utf8"), { from });
  // The two handwritten companions have no Tailwind directives. The plugin
  // takes a fast path and does not minify them, unlike globals.css.
  const css = name === "globals" ? compiled.css : optimizeCompanionRootStyle(compiled.css, from);
  const rules = postcss.parse(css, { from }).nodes;
  // Only reopen the named utilities layer. Anonymous layers, nested rules,
  // media groups and the global layer declaration must remain indivisible.
  const units = [];
  for (const rule of rules) {
    if (rule.type === "atrule" && rule.name === "layer" && rule.params === "utilities" && rule.nodes) {
      let group = [];
      let size = 0;
      let media;
      const flush = () => {
        if (!group.length) return;
        const unit = "@layer utilities{" + group.join("") + "}";
        units.push({css:unit, media});
        group = [];
        size = 0;
      };
      for (const child of rule.nodes) {
        const value = child.toString();
        const nextMedia = isolatedMedia(child);
        if (group.length && media !== nextMedia) flush();
        media = nextMedia;
        group.push(value);
        size += value.length;
        // Keep a consecutive desktop run indivisible for the media link.
        if (!media && size >= 4500) flush();
      }
      flush();
    } else {
      units.push({css:rule.toString() + (rule.type === "atrule" && !rule.nodes ? ";" : ""), media:isolatedMedia(rule)});
    }
  }
  const serialized = units.map(unit=>unit.css).join("");
  const normalize = value => value.replaceAll("}@layer utilities{", "");
  if (normalize(serialized).replace(/\s+/g,"") !== normalize(css).replace(/\s+/g,"")) {
    throw new Error("Stylesheet serialization changed " + name);
  }
  ordered.push(...units);
}

// Same cascade in every viewport. Keep qualifying width runs
// nonblocking on narrow viewports; coalesce hover-only rules with surrounding
// universal CSS because a narrow mouse/hybrid browser can still match them.
// Bound the narrow blocking-link count and let route CSS share priority.
const parts = partitionRootStyles(ordered, measure, ROOT_STYLE_BUILD_OPTIONS);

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
