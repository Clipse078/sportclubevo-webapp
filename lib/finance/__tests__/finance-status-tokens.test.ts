import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
const read=(path:string)=>readFileSync(new URL("../../../"+path,import.meta.url),"utf8");

describe("Finance semantic status tokens",()=>{
  it("the same success and error tokens apply to trend and comparison values",()=>{
    const trends=read("components/admin/finance/trends.module.css");
    const period=read("components/admin/finance/financePeriod.module.css");
    const planning=read("components/admin/finance/planning.module.css");
    expect(period).toMatch(/\[data-change=gain\]\{color:var\(--sce-color-status-success,/);
    expect(period).toMatch(/\[data-change=loss\]\{color:var\(--sce-color-status-error,/);
    expect(planning).toContain("[data-tone=good]{color:var(--sce-color-status-success,");
    expect(planning).toContain("[data-tone=bad]{color:var(--sce-color-status-error,");
    expect(period).toContain(".net strong{display:block;color:var(--foreground);");
    expect(trends).toContain(' [data-change="gain"]{color:var(--sce-color-status-success,');
    expect(trends).toContain(' [data-change="loss"]{color:var(--sce-color-status-error,');
  });
  it("uses existing theme-aware status tokens with no new brand colours",()=>{
    const global=read("app/globals.css");
    expect(global).toContain("--sce-color-status-success: var(--sce-success)");
    expect(global).toContain("--sce-color-status-error: var(--sce-danger)");
  });
});
