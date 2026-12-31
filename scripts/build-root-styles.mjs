// Keep each blocking download small on connections shared with the hydration scripts.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";

const parts = [];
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
        if (size >= 15500) {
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
  let nextCheck = 80000;
  let current = parts.pop() ?? "";
  for (const unit of units) {
    current += unit;
    if (current.length >= nextCheck) {
      if (measure(current) < 16384) {
        nextCheck = current.length + 4000;
        continue;
      }
      nextCheck = 80000;
      parts.push(current);
      current = "";
    }
  }
  if (current) parts.push(current);
}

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
