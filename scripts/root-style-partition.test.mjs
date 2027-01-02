import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import postcss from "postcss";
import { optimizeCompanionRootStyle } from "./root-style-companion.mjs";
import { isolatedMedia, partitionRootStyles, ROOT_STYLE_BUILD_OPTIONS } from "./root-style-partition.mjs";

const media = params => isolatedMedia({ type:"atrule", name:"media", params });
test("outer links are safe supersets of only monotonically narrower queries", () => {
  assert.equal(media("(min-width: 48rem)"), "(min-width:40rem)");
  assert.equal(media("(width >= 640px)"), "(min-width:640px)");
  assert.equal(media("(min-width: 768px)"), "(min-width:640px)");
  assert.equal(media("(min-width: 39rem)"), undefined);
  assert.equal(media("(max-width: 39.999rem)"), undefined);
  assert.equal(media("(min-width: 40rem), (orientation: portrait)"), undefined);
  assert.equal(media("(min-width: 639px)"), undefined);
  assert.equal(media("(prefers-reduced-motion: reduce)"), undefined);
  assert.equal(media("print"), "print");
  assert.equal(media("(hover: hover)"), "(hover:hover)");
  assert.equal(media("(hover: none)"), undefined);
  assert.equal(media("(hover: hover), (pointer: coarse)"), undefined);
  assert.equal(media("(any-hover: hover)"), undefined);
  assert.equal(media("(prefers-reduced-motion: no-preference) and (any-hover: hover) and (width >= 40rem)"),
    "(min-width:40rem) and (any-hover:hover) and (prefers-reduced-motion:no-preference)");
  assert.equal(media("(min-width: 40rem) and (any-hover: hover)"), undefined);
});

test("partition keeps every byte and exact cascade order including reopened layers", () => {
  const units = [
    {css:"@layer theme,base,utilities;"},
    {css:"@layer utilities{.base{color:red}}"},
    {css:"@layer utilities{@media(min-width:40rem){.base{color:blue}}}",media:"(min-width:40rem)"},
    {css:"@layer utilities{@media(min-width:48rem){.base{color:green}}}",media:"(min-width:40rem)"},
    {css:".base{line-height:1.5}"},
    {css:"@media print{.base{color:black}}",media:"print"},
    {css:".base{font-weight:600}"},
    {css:"@media(min-width:640px){.base{padding:1rem}}",media:"(min-width:640px)"},
    {css:".base{margin:0}"},
  ];
  const parts=partitionRootStyles(units, css=>css.length,{minimumConditionalBytes:1,criticalTargetBytes:40,maximumConditionalLinks:3});
  assert.equal(parts.map(p=>p.css).join(""),units.map(u=>u.css).join(""));
  assert.deepEqual(parts.filter(p=>p.media).map(p=>p.media),["(min-width:40rem)","print","(min-width:640px)"]);
  assert.equal(parts[0].media,undefined);
  assert.equal(parts.at(-1).media,undefined);
});

test("small or excess conditional runs remain blocking rather than reorder CSS", () => {
  const units = [
    {css:"a".repeat(40),media:"(min-width:40rem)"},{css:"base1"},
    {css:"b".repeat(30),media:"print"},{css:"base2"},
    {css:"c".repeat(20),media:"(min-width:640px)"},{css:"base3"},
    {css:"d",media:"print"},{css:"base4"},
  ];
  const parts=partitionRootStyles(units, css=>css.length,{minimumConditionalBytes:5,maximumConditionalLinks:2,criticalTargetBytes:12});
  assert.deepEqual(parts.filter(p=>p.media).map(p=>p.media),["(min-width:40rem)","print"]);
  assert.equal(parts.map(p=>p.css).join(""), units.map(u=>u.css).join(""));
});

test("hover-only rules retain their exact conditional cascade position", () => {
  const units = [
    {css:".card{color:red}"},
    {css:"@layer utilities{@media(hover:hover){.card:hover{color:blue}}}",media:media("(hover: hover)")},
    {css:".card:focus-visible{color:green}"},
  ];
  const parts = partitionRootStyles(units, css=>css.length,{minimumConditionalBytes:1});
  assert.equal(parts.map(part=>part.css).join(""), units.map(unit=>unit.css).join(""));
  assert.equal(parts[1].media,"(hover:hover)");
  assert.equal(parts[0].media,undefined);
  assert.equal(parts[2].media,undefined);
});

test("default partition prioritizes guaranteed narrow nonmatching links and balances blocking fragments", () => {
  // Model the observed order/relative compressed sizes, while keeping the
  // real gzip measurement in the build script and every original CSS rule.
  const units=[
    {css:"a".repeat(17439)}, {css:"b".repeat(17405)},
    {css:"h".repeat(2916),media:"(hover:hover)"}, {css:"c".repeat(5188)},
    {css:"d".repeat(7876),media:"(min-width:40rem)"},
    {css:"e".repeat(6337)},
    {css:"f".repeat(2452),media:"(min-width:40rem) and (any-hover:hover) and (prefers-reduced-motion:no-preference)"},
    {css:"g".repeat(18934)}
  ];
  const parts=partitionRootStyles(units,css=>css.length);
  assert.deepEqual(parts.filter(part=>part.media).map(part=>part.media),[
    "(min-width:40rem)","(min-width:40rem) and (any-hover:hover) and (prefers-reduced-motion:no-preference)"
  ]);
  assert.equal(parts.filter(part=>!part.media).length,5);
  assert(parts.filter(part=>!part.media).every(part=>part.css.length<=19000), "No avoidable large blocking range");
  assert.equal(parts.map(part=>part.css).join(""),units.map(unit=>unit.css).join(""));
  assert(parts.some(part=>!part.media&&part.css.includes("h".repeat(2916))));
});


test("connection-constrained 22k target coalesces otherwise competing blocking links", () => {
  const units=[{css:"a".repeat(11000)},{css:"b".repeat(11000)},{css:"c".repeat(11000)},{css:"d".repeat(11000)},{css:"e".repeat(8000),media:"(min-width:40rem)"},{css:"f".repeat(14000)}];
  const parts=partitionRootStyles(units,css=>css.length,{criticalTargetBytes:22000});
  assert.equal(parts.filter(part=>!part.media).length,3);
  assert.equal(parts.filter(part=>part.media).length,1);
  assert(parts.filter(part=>!part.media).every(part=>part.css.length<=22000));
  assert.equal(parts.map(part=>part.css).join(""),units.map(unit=>unit.css).join(""));
});

test("production grouping avoids an extra blocking hover link on narrow mouse and hybrid browsers", () => {
  // Exact representative compressed run sizes in the held workspace
  // candidate: two universal, hover-only, one small universal, desktop width,
  // and two universal. The synthetic measurement is intentionally deterministic.
  const units=[
    {css:"a".repeat(17451)}, {css:"b".repeat(17444)},
    {css:"h".repeat(2916),media:"(hover:hover)"}, {css:"c".repeat(5183)},
    {css:"d".repeat(7808),media:"(min-width:40rem)"},
    {css:"e".repeat(14076)}, {css:"f".repeat(14122)}
  ];
  const parts=partitionRootStyles(units,css=>css.length,ROOT_STYLE_BUILD_OPTIONS);
  assert.deepEqual(parts.filter(part=>part.media).map(part=>part.media),["(min-width:40rem)"]);
  // Coarse indivisible groups cannot achieve four links and the 22k cap:
  // a+b cannot fit; b+h+c cannot fit; the width link separates e and f.
  // Keep the hard cap and original cascade: five critical fragments are required.
  assert.equal(parts.filter(part=>!part.media).length,5);
  assert(parts.filter(part=>!part.media).every(part=>part.css.length<=22000));
  assert(parts.some(part=>!part.media&&part.css.includes("h".repeat(2916))));
  assert.equal(parts.map(part=>part.css).join(""),units.map(unit=>unit.css).join(""));
});

test("four critical links remain possible with production-style safe rule boundaries", () => {
  const units=[
    {css:"a".repeat(17451)}, {css:"b".repeat(3920)}, {css:"b".repeat(13524)},
    {css:"h".repeat(2916),media:"(hover:hover)"}, {css:"c".repeat(5183)},
    {css:"d".repeat(7808),media:"(min-width:40rem)"},
    {css:"e".repeat(14076)}, {css:"f".repeat(14122)}
  ];
  const parts=partitionRootStyles(units,css=>css.length,ROOT_STYLE_BUILD_OPTIONS);
  assert.equal(parts.filter(part=>!part.media).length,4);
  assert(parts.filter(part=>!part.media).every(part=>part.css.length<=22000));
  assert.deepEqual(parts.filter(part=>part.media).map(part=>part.media),["(min-width:40rem)"]);
  assert.equal(parts.map(part=>part.css).join(""),units.map(unit=>unit.css).join(""));
});

test("a single oversized indivisible group remains exact without straddling smaller rules", () => {
  const units=[{css:"a".repeat(1000)},{css:"b".repeat(25000)},{css:"c".repeat(1000)}];
  const parts=partitionRootStyles(units,css=>css.length,ROOT_STYLE_BUILD_OPTIONS);
  assert.equal(parts.map(part=>part.css).join(""),units.map(unit=>unit.css).join(""));
  assert.deepEqual(parts.filter(part=>part.css.length>22000).map(part=>part.css),[units[1].css]);
});

test("production defers a second desktop run only within the narrow blocking budget", () => {
  const desktop = "(min-width:40rem)";
  const motion = desktop + " and (any-hover:hover) and (prefers-reduced-motion:no-preference)";
  const units = [
    {css:"a".repeat(21000)}, {css:"b".repeat(21000)},
    {css:"d".repeat(7877),media:desktop}, {css:"e".repeat(6300)},
    {css:"f".repeat(2452),media:motion}, {css:"g".repeat(9500)}, {css:"i".repeat(9000)}
  ];
  const split = input => partitionRootStyles(input, css=>css.length, ROOT_STYLE_BUILD_OPTIONS);
  const parts = split(units);
  assert.deepEqual(parts.filter(p=>p.media).map(p=>p.media),[desktop,motion]);
  assert.equal(parts.filter(p=>!p.media).length,4);
  assert.equal(parts.map(p=>p.css).join(""),units.map(u=>u.css).join(""));
  // With a smaller tail this would add a blocking request on phones.
  const short = split(units.slice(0,-1));
  assert.deepEqual(short.filter(p=>p.media).map(p=>p.media),[desktop]);
});


test("minifies non-Tailwind companion styles without changing conditional and important override semantics", async () => {
  const fixture = `
    .sce-surface { color: var(--foreground); }
    @media screen and (forced-colors: none) {
      .sce-surface { color: var(--surface); }
    }
    .sce-surface[data-tone="open"] { color: var(--ink) !important; }
  `;
  const optimized = optimizeCompanionRootStyle(fixture, "companion.css");
  const root = postcss.parse(optimized);
  assert.equal(root.nodes[0].selector, ".sce-surface");
  assert.equal(root.nodes[0].nodes[0].value, "var(--foreground)");
  assert.equal(root.nodes[1].name, "media");
  assert.match(root.nodes[1].params, /forced-colors\s*:\s*none/);
  assert.equal(root.nodes[1].nodes[0].nodes[0].value, "var(--surface)");
  const override = root.nodes[2];
  assert.match(override.selector, /data-tone/);
  assert.equal(override.nodes[0].value, "var(--ink)");
  assert.equal(override.nodes[0].important, true);

  for (const name of ["warm-layout", "status-colors"]) {
    const file = new URL("../app/" + name + ".css", import.meta.url);
    const original = await readFile(file, "utf8");
    const minified = optimizeCompanionRootStyle(original, file.pathname);
    assert(gzipSync(minified).length < gzipSync(original).length, name + " should ship fewer bytes");
  }
});
