// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { BudgetFundingJumpLinks } from "../BudgetFundingJumpLinks";
import { readFileSync } from "node:fs";
afterEach(cleanup);

it("links directly to both focusable funding destinations without changing the annual route",()=>{
  render(<BudgetFundingJumpLinks label="Saisonbudget-Navigation" seasonLabel="Saisonbudgets planen" crossYearLabel="Saisonbudget über Finanzjahre"/>);
  expect(screen.getByRole("navigation",{name:"Saisonbudget-Navigation"})).toBeTruthy();
  expect(screen.getByRole("link",{name:"Saisonbudgets planen"}).getAttribute("href")).toBe("#finance-season-funding");
  expect(screen.getByRole("link",{name:"Saisonbudget über Finanzjahre"}).getAttribute("href")).toBe("#finance-cross-year-funding");
  for(const [file,id] of [["SeasonFundingPreview.tsx","finance-season-funding"],["CrossYearSeasonFundingPreview.tsx","finance-cross-year-funding"]]){
    const source=readFileSync("components/admin/finance/"+file,"utf8");
    expect(source).toContain('id="'+id+'" tabIndex={-1}');
    expect(source).toContain("scroll-mt-28");
  }
  const panel=readFileSync("components/admin/finance/FinanceBudgetWorkspacePanel.tsx","utf8");
  expect(panel).toContain("yearSelected && snapshot?.versionId ? <BudgetFundingJumpLinks");
});

it.each(["de","en","fr","it"])("provides the localized link labels in %s",(locale)=>{
  const budget=JSON.parse(readFileSync("messages/"+locale+".json","utf8")).Finance.budget;
  for(const key of ["fundingNavigation","seasonFundingJump","crossYearFundingJump"]){
    expect(typeof budget[key]).toBe("string");
    expect(budget[key].length).toBeGreaterThan(5);
  }
});
