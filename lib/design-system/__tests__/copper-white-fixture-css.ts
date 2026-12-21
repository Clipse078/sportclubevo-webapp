import {resolve} from "node:path";

export async function bundleStyles(){
 const {build}=await import("vite");
 const entry=resolve("synthetic-shared-focus.ts");
 const result=await build({
  configFile:false,publicDir:false,logLevel:"error",
  resolve:{alias:{"@":resolve(".")}},
  plugins:[{
   name:"synthetic-shared-focus",
   resolveId(id){if(id===entry)return entry;},
   load(id){if(id===entry)return `import "@/app/globals.css";import "@/app/warm-layout.css";`;},
  }],
  build:{write:false,cssCodeSplit:false,rollupOptions:{input:entry}},
 });
 const output=Array.isArray(result)?result[0]:result;
 if(!("output" in output))throw Error("Missing shared CSS fixture build");
 const css=output.output.find(file=>file.fileName.endsWith(".css"));
 if(css?.type!=="asset")throw Error("Missing shared CSS fixture");
 return typeof css.source==="string"?css.source:new TextDecoder().decode(css.source);
}
