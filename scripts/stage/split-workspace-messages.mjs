// messages/de.json remains the only editable translation source.
// Generate deterministic, route-owned client catalogues; builds fail on drift.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const canonical = JSON.parse(readFileSync(new URL("../../messages/de.json", import.meta.url), "utf8"));
const { Finance, ...common } = canonical;
if (!Finance || typeof Finance !== "object" || Array.isArray(Finance) || !Object.keys(Finance).length || !Object.keys(common).length) throw Error("Cannot split malformed canonical workspace catalogue");
const directory = new URL("../../i18n/generated/", import.meta.url);
const files = [["de-common.json",common],["de-finance.json",Finance]];
const args=process.argv.slice(2);
if(args.length!==1 || !["--check","--write"].includes(args[0])) throw Error("Specify --check or --write");
const check=args[0]==="--check";
if(!check) mkdirSync(directory,{recursive:true});
for(const [name, data] of files){
  const target=new URL(name,directory);
  const content=JSON.stringify(data,null,2)+"\n";
  if(check){
    if(readFileSync(target,"utf8")!==content) throw Error(fileURLToPath(target)+" differs from messages/de.json; run node scripts/stage/split-workspace-messages.mjs --write and commit both generated files");
  }else writeFileSync(target,content);
}
console.log("Canonical workspace catalogue parity verified: "+Object.keys(common).length+" common namespaces, Finance isolated.");
