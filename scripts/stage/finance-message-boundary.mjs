// Read-only route ownership inventory for the measured shared client catalogue.
// No execution of application modules, no host paths, no translation values.
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {posix as path} from "node:path";
import ts from "typescript";

const roots=["app","components","lib","hooks","i18n"];
const extensions=[".tsx",".ts",".jsx",".js",".mts",".mjs",".cts",".cjs"];
const files=execFileSync("git",["ls-files","-z","--",...roots],{encoding:"utf8",maxBuffer:8*1024*1024})
  .split("\0").filter(file=>extensions.some(ext=>file.endsWith(ext)) &&
    !/(?:^|\/)__tests__\/|\.(?:test|spec)\.[^.]+$|\.d\.[^.]+$/.test(file));
const known=new Set(files),parents=new Map(),consumers=[],dynamic=new Set(),unresolved=new Set();

function resolve(from,specifier) {
  const base=specifier.startsWith("@/")?specifier.slice(2):specifier.startsWith(".")?
    path.normalize(path.join(path.dirname(from),specifier)):null;
  if(base===null)return null;
  const variants=[base,...extensions.map(ext=>base+ext),...extensions.map(ext=>path.join(base,"index"+ext)),
    ...(/\.[cm]?js$/.test(base)?extensions.map(ext=>base.replace(/\.[cm]?js$/,ext)):[])];
  return variants.find(file=>known.has(file))??null;
}
function edge(from,specifier) {
  const target=resolve(from,specifier);
  if(!target) {
    if((specifier.startsWith("@/")||specifier.startsWith(".")) && /(?:finance|Finance)/.test(specifier) &&
       !/\.(?:css|json|svg|png|webp)$/.test(specifier))unresolved.add(from);
    return;
  }
  if(!parents.has(target))parents.set(target,new Set());
  parents.get(target).add(from);
}
function importIsTypeOnly(node) {
  const clause=node.importClause;
  if(!clause)return false;
  if(clause.isTypeOnly)return true;
  const named=clause.namedBindings;
  return !clause.name&&named&&ts.isNamedImports(named)&&named.elements.length>0&&named.elements.every(item=>item.isTypeOnly);
}
for(const file of files){
  const code=readFileSync(file,"utf8");
  // Include direct namespace consumers and generic client-catalog readers that reference Finance.
  if(/\buseTranslations\s*\(\s*["'`]Finance(?:\.|["'`])/.test(code) ||
    (/\b(?:useMessages\s*\(|useTranslations\s*\(\s*\))/.test(code) && /\bFinance\b/.test(code)))consumers.push(file);
  const ast=ts.createSourceFile(file,code,ts.ScriptTarget.Latest,true);
  function walk(node){
    if(ts.isImportDeclaration(node)&&!importIsTypeOnly(node)&&ts.isStringLiteral(node.moduleSpecifier))edge(file,node.moduleSpecifier.text);
    if(ts.isExportDeclaration(node)&&!node.isTypeOnly&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier))edge(file,node.moduleSpecifier.text);
    if(ts.isCallExpression(node)&&(node.expression.kind===ts.SyntaxKind.ImportKeyword ||
      ts.isIdentifier(node.expression)&&node.expression.text==="require")){
      const arg=node.arguments[0];
      if(arg&&ts.isStringLiteralLike(arg))edge(file,arg.text);
      else dynamic.add(file);
    }
    ts.forEachChild(node,walk);
  }
  walk(ast);
}
const chain=new Map(consumers.map(file=>[file,[file]])),queue=[...consumers];
for(let i=0;i<queue.length;i++){
  const child=queue[i];
  for(const parent of parents.get(child)??[]){
    if(chain.has(parent))continue;
    chain.set(parent,[parent,...chain.get(child)]);queue.push(parent);
  }
}
const entry=/(?:^|\/)(?:page|layout|template|default|loading|error|global-error|not-found)\.(?:tsx|ts|jsx|js)$/;
const reached=[...chain.keys()].filter(file=>file.startsWith("app/")&&entry.test(file)).sort();
const boundary="app/(admin)/dashboard/finance/";
const outside=reached.filter(file=>!file.startsWith(boundary)).map(file=>({entry:file,chain:chain.get(file)}));
console.log("SCE_FINANCE_MESSAGE_BOUNDARY "+JSON.stringify({
  consumerCount:consumers.length,financeEntryCount:reached.length-outside.length,outside,
  dynamicLocalImportSources:[...dynamic].sort(),unresolvedFinanceImportSources:[...unresolved].sort(),
}));
if(!consumers.length||!reached.length)throw Error("Finance message route inventory empty");

if (process.argv.includes("--assert") && (outside.length || unresolved.size)) {
  throw Error("Finance translation consumer is not proven to be within its route provider; keep the catalogue at root or relocate the consumer.");
}
