// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
    load={async()=>({editable:true, revision:1, departments:["Nachwuchs"],teams:[{id:"u",name:"U15"}],inactiveTeams:[],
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

it("reviews saved team allocations, marks dirty drafts and never implicitly changes a team or budget", async () => {
  let reads = 0;
  let writes = 0;
  const load = async () => {
    reads++;
    if (reads > 1) throw Error("offline");
    return { editable: true, revision: 1, departments: ["Sport"],
      teams: [{ id: "active", name: "Aktiv" }, { id: "new", name: "Neu" }],
      inactiveTeams: [{ id: "inactive", name: "Ehemalig" }],
      rows: [{ name: "Sport", amountMinor: 30000, teams: [
        { id: "active", name: "Aktiv", amountMinor: 0 },
        { id: "inactive", name: "Ehemalig", amountMinor: 10000 },
        { id: "unknown", name: "Historisch", amountMinor: 20000 },
      ] }] };
  };
  render(<DepartmentPlan currency="CHF" locale="de-CH" version="v1" expenses={30000} load={load}
    persist={async () => { writes++; return { error: "not expected" }; }} />);
  fireEvent.click(screen.getByText("Ausgaben nach Abteilung"));
  await screen.findByText("Teamanteile prüfen");
  expect(screen.getByText(/Keine Saisonfreigabe/)).toBeTruthy();
  expect(screen.getByText(/nicht auflösbare Teamzuordnung/)).toBeTruthy();
  expect(screen.getByText("Historisch · Zuordnung prüfen")).toBeTruthy();
  expect(screen.getByText("Ehemalig · inaktiv")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Prüfliste öffnen" }));
  expect(screen.getByText("Budget zuweisen")).toBeTruthy();
  expect(screen.getByText("Nicht zugeteilt")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Team 1.1 Anteil in CHF"), { target: { value: "1" } });
  expect(screen.getByText(/Entwurf noch nicht gespeichert/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Aktualisieren" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Verwerfen" }));
  fireEvent.click(screen.getByRole("button", { name: "Aktualisieren" }));
  await screen.findByText(/Prüfung nicht aktuell/);
  expect(screen.queryByText("Budget zuweisen")).toBeNull();
  expect(writes).toBe(0);
});

it("paginates a mixed inactive/unallocated review at 25 rows, even with long names", async () => {
  const teams = Array.from({ length: 50 }, (_, index) => ({ id: "t" + index, name: "Synthetic team " + index }));
  render(<DepartmentPlan currency="CHF" locale="de-CH" version="v1" expenses={100}
    readOnly load={async () => ({ editable: false, revision: 1, departments: ["Sport"], teams,
      inactiveTeams: [{ id: "old", name: "Synthetic inactive" }],
      rows: [{ name: "Sport", amountMinor: 100, teams: [{ id: "old", name: "Old", amountMinor: 100 }] }] })} />);
  fireEvent.click(screen.getByText("Ausgaben nach Abteilung"));
  await screen.findByText("Teamanteile prüfen");
  const review = within(screen.getByRole("region", { name: "Teamanteile prüfen" }));
  fireEvent.click(review.getByRole("button", { name: "Prüfliste öffnen" }));
  expect(review.getAllByRole("listitem")).toHaveLength(25);
  expect(review.getByText("Synthetic inactive")).toBeTruthy();
  expect(review.getByText("Synthetic team 23")).toBeTruthy();
  expect(review.queryByText("Synthetic team 24")).toBeNull();
  fireEvent.click(review.getByRole("button", { name: "Weiter" }));
  expect(review.getAllByRole("listitem")).toHaveLength(25);
  expect(review.getByText("Synthetic team 24")).toBeTruthy();
  expect(review.getByText("Synthetic team 48")).toBeTruthy();
  fireEvent.click(review.getByRole("button", { name: "Weiter" }));
  expect(review.getAllByRole("listitem")).toHaveLength(1);
  expect(review.getByText("Synthetic team 49")).toBeTruthy();
  expect((review.getByRole("button", { name: "Weiter" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Prüfliste schliessen" }));
  expect(review.queryByRole("listitem")).toBeNull();
  expect(screen.queryByRole("button", { name: "Aufteilung speichern" })).toBeNull();
});
