// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DepartmentPlan } from "../DepartmentPlan";
import { DraftOutlook } from "../DraftOutlook";

afterEach(cleanup);
it("separates a negative draft from approval and carries the chosen year", () => {
  render(<DraftOutlook draft={{year:"fy1",name:"Test",totalExpenseMinor:30000,totalIncomeMinor:20000,resultMinor:-10000}} currency="CHF" locale="de-CH"/>);
  expect(screen.getByText("Geplantes Defizit")).toBeTruthy();
  expect(screen.getByText("-100 CHF")).toBeTruthy();
  expect(screen.getByRole("link").getAttribute("href")).toBe("/dashboard/finance/budget?yearId=fy1");
});
it("calculates exact Swiss amounts, flags duplicates and refuses malformed values", () => {
  render(<DepartmentPlan currency="CHF" locale="de-CH" version="v1" expenses={123456}/>);
  fireEvent.click(screen.getByText("Ausgaben nach Abteilung"));
  const enter=(name:string,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}});
  enter("Abteilung 1","Aktive");
  enter("Betrag 1 in CHF","1’234,56");
  expect(screen.getByText("Vollständig verteilt")).toBeTruthy();
  enter("Betrag 1 in CHF","1'234.57");
  expect(screen.getByText("Über Budget · 0.01 CHF")).toBeTruthy();
  fireEvent.click(screen.getByText("Abteilung"));
  enter("Abteilung 2"," aktive ");
  expect(screen.getByText(/eindeutig benennen/)).toBeTruthy();
  enter("Abteilung 2","U21");
  enter("Betrag 2 in CHF","1'23");
  expect(screen.queryByText("Datei sichern")).toBeNull();
});

// The department is the denominator for team percentages, not a second expense.
it("shows the club and team scales separately and recalculates after a change", async () => {
  render(<DepartmentPlan currency="CHF" locale="de-CH" version="v1" expenses={1000000}
    load={async()=>({editable:true, revision:1, departments:["Nachwuchs"],teams:[{id:"u",name:"U15"}],
      rows:[{name:"Nachwuchs",amountMinor:600000,teams:[{id:"u",name:"U15",amountMinor:250000}]}]})}/>);
  fireEvent.click(screen.getByText("Ausgaben nach Abteilung"));
  const graph=await screen.findByLabelText("Budgetverteilung");
  expect(graph.textContent).toContain("60%");
  fireEvent.click(screen.getByText("Nachwuchs"));
  expect(graph.textContent).toContain("41.67%");
  fireEvent.change(screen.getByLabelText("Team 1.1 Anteil in CHF"),{target:{value:"3000"}});
  expect(graph.textContent).toContain("50%");
  expect(screen.getByText(/Noch zu verteilen/).textContent).toMatch(/4.000 CHF/);
});
