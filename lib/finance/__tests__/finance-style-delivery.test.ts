import {readFileSync} from "node:fs";
import {gzipSync} from "node:zlib";
import {describe,expect,it} from "vitest";

const read=(file:string)=>readFileSync(new URL("../../../components/admin/finance/"+file,import.meta.url),"utf8");
const sharedModules={
  "FinanceWorkspaceTabs.tsx":"financeTabs.module.css",
  "FinancePeriod.tsx":"financePeriod.module.css",
  "PeriodActivity.tsx":"financePeriod.module.css",
  "useFinanceRange.tsx":"financePeriod.module.css",
  "FinanceMeasurementPeriodSlicer.tsx":"financePeriod.module.css",
};

describe("Finance route stylesheet delivery",()=>{
  it("keeps shared finance controls independent of planning and chart styles",()=>{
    for(const [file,module] of Object.entries(sharedModules)){
      const source=read(file);
      expect(source).toContain('from "./'+module+'"');
      expect(source).not.toMatch(/from ["']\.\/(planning|trends)\.module\.css["']/);
    }
    expect(read("FinanceTrends.tsx")).toContain('from "./trends.module.css"');
    expect(read("FinanceTrends.tsx")).toContain('from "./financePeriod.module.css"');
  });
  it("retains local class definitions for all shared and chart component references",()=>{
    const check=(source:string,alias:string,css:string)=>{
      const refs=[...source.matchAll(new RegExp("\\b"+alias+"\\.([a-zA-Z_][a-zA-Z0-9_]*)","g"))];
      expect(refs.length).toBeGreaterThan(0);
      for(const ref of refs) expect(css).toMatch(new RegExp("\\."+ref[1]+"(?![a-zA-Z0-9_-])"));
    };
    for(const [file,module] of Object.entries(sharedModules)) check(read(file),"s",read(module));
    const trends=read("FinanceTrends.tsx");
    check(trends,"s",read("trends.module.css"));
    check(trends,"periodStyles",read("financePeriod.module.css"));
    expect(read("planning.module.css")).not.toMatch(/\.subnav(?![a-zA-Z0-9_-])/);
    expect(read("trends.module.css")).not.toMatch(/\.(period|controls|navigator|presets|editor|net|activity|breakdown|kpis|basis)(?![a-zA-Z0-9_-])/);
  });
  it("bounds compressed source size of the two lightweight modules",()=>{
    // This is a source delivery guard, not a measured browser/network performance score.
    const bytes=["financeTabs.module.css","financePeriod.module.css"].reduce((sum,file)=>sum+gzipSync(read(file)).length,0);
    expect(bytes).toBeLessThanOrEqual(3000);
  });
});
