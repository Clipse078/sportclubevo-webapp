import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { createDiagnosticPlan, diagnosticConfig } from "./typecheck-diagnostic.mjs";

function fixture(run) {
  const root = mkdtempSync(join(tmpdir(), "sce-type-partition-"));
  const write = (name, contents) => {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
    return path;
  };
  try {
    write("tsconfig.json", JSON.stringify({compilerOptions: {
      strict: true, noEmit: true, module: "esnext", moduleResolution: "bundler",
      paths: {"@/*": ["./*"]}, skipLibCheck: true, types: [],
    }, include: ["**/*.ts", "**/*.mts"], exclude: ["**/*.test.ts"]}));
    write("shared.d.ts", "declare interface Shared { value: string }");
    write("lib/util/value.ts", "export const value = 'ok'");
    write("lib/util/consumer.ts", "import { value } from '@/lib/util/value'; export const item: Shared = {value};");
    write("scripts/global.ts", "interface ScriptGlobal { key: string }");
    write("scripts/augmentation.mts", "export {}; declare global { interface Window { fixtureFlag: boolean } }");
    write("scripts/check.ts", "export const flag: boolean = window.fixtureFlag;");
    write("app/route.ts", "export const data: ScriptGlobal = {key: 'safe'};");
    write("lib/excluded.test.ts", "export const wrong: number = 'ignored by original config';");
    return run(root, write);
  } finally { rmSync(root, {recursive: true, force: true}); }
}

test("every original root assigned once; declarations, globals and augmentations shared", () => fixture(root => {
  const plan = createDiagnosticPlan(join(root,"tsconfig.json"),1);
  assert.equal(plan.totalRoots,7);
  assert.equal(plan.common.length,3);
  assert.equal(plan.shards.length,4);
  const all = new Set([...plan.common,...plan.shards.flatMap(s=>s.roots)]);
  assert.equal(all.size,plan.totalRoots);
  assert(![...all].some(p=>p.endsWith(".test.ts")));
  assert(plan.common.some(p=>p.endsWith("augmentation.mts")));
  assert.throws(()=>diagnosticConfig(plan,"unknown"),/Unknown/);
}));

test("original options, declarations and transitive aliases survive; selected root errors remain", () => fixture((root,write)=>{
  const plan=createDiagnosticPlan(join(root,"tsconfig.json"),1);
  const selection=plan.shards.find(s=>s.roots.some(f=>f.endsWith("consumer.ts")));
  const configPath=write("diagnostic.json",JSON.stringify(diagnosticConfig(plan,selection.id)));
  const parse=()=>ts.parseJsonConfigFileContent(ts.readConfigFile(configPath,ts.sys.readFile).config,ts.sys,root,undefined,configPath);
  const parsed=parse();
  assert.equal(parsed.options.strict,true);
  assert.equal(parsed.options.noEmit,true);
  assert.equal(parsed.options.incremental,false);
  let program=ts.createProgram(parsed.fileNames,parsed.options);
  assert(program.getSourceFiles().some(f=>f.fileName.endsWith("/lib/util/value.ts")));
  assert.deepEqual(ts.getPreEmitDiagnostics(program),[]);
  write("lib/util/consumer.ts","import { value } from '@/lib/util/value'; export const item: number = value;");
  program=ts.createProgram(parsed.fileNames,parsed.options);
  assert(ts.getPreEmitDiagnostics(program).some(d=>d.code===2322));
}));

test("a non-strict or noCheck base config is refused",()=>fixture((root,write)=>{
  for (const options of [{strict:false,noEmit:true},{strict:true,noEmit:true,noCheck:true}]) {
    const config=write("unsafe.json",JSON.stringify({compilerOptions:options,include:["**/*.ts"]}));
    assert.throws(()=>createDiagnosticPlan(config),/strict/);
  }
}));
