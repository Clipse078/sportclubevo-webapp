// Non-scoring cold-start diagnostic for the exact disposable CI baseline/candidate.
// No source text, parameters, URLs or database traffic are logged.
// Exclusive _compile wall time includes parser and local module initialization,
// subtracting nested CommonJS compilation, not a pure CPU metric.
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";
const output = process.env.SCE_FIRST_SIX_MODULE_PROFILE;
if (process.env.CI !== "true" || process.env.APP_ENV !== "local" || !output ||
    !output.endsWith(".cpuprofile.modules.json") || !output.includes(path.sep + ".tmp" + path.sep + "first-six-performance" + path.sep)) {
  throw new Error("Cold module diagnostic requires the isolated CI benchmark");
}
const original = Module.prototype._compile;
const stack = [];
const rows = new Map();
Module.prototype._compile = function (source, filename) {
  const current = { start: performance.now(), nested: 0 };
  stack.push(current);
  try { return original.call(this, source, filename); }
  finally {
    const elapsed = performance.now() - current.start;
    stack.pop();
    if (stack.length) stack[stack.length - 1].nested += elapsed;
    const relative = path.relative(process.cwd(),filename).replaceAll(path.sep,"/");
    const name = relative.startsWith("../") ? "(external module)" : relative;
    const row = rows.get(name) || { module:name, bytes:0, count:0, exclusiveMs:0, inclusiveMs:0 };
    row.bytes += Buffer.byteLength(source); row.count++; row.exclusiveMs += Math.max(0,elapsed-current.nested); row.inclusiveMs += elapsed;
    rows.set(name,row);
  }
};
process.once("exit", () => {
  const all = [...rows.values()];
  const top = all.sort((a,b)=>b.exclusiveMs-a.exclusiveMs).slice(0,25)
    .map(row=>({...row,exclusiveMs:Math.round(row.exclusiveMs),inclusiveMs:Math.round(row.inclusiveMs)}));
  try { fs.writeFileSync(output,JSON.stringify({compiledModules:all.length,top})); } catch { /* diagnostic only */ }
});
