// Balance critical CSS links on connections shared with hydration scripts.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { isolatedMedia, partitionRootStyles } from "./root-style-partition.mjs";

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

// Same cascade in every viewport; balance critical ranges, isolate only a few substantial conditional runs.
// The exact workspace trace showed six universal requests delaying the final
// route CSS by ~420ms. Coalesce the smaller universal ranges to the existing
// STAGE-sized 22KB target; conditional CSS and cascade are still intact.
const parts = partitionRootStyles(ordered, measure, { criticalTargetBytes: 22000 });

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
