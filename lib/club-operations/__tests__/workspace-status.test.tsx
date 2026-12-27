// @vitest-environment jsdom
import {afterEach,describe,it,expect} from "vitest";
import {render,screen,fireEvent,cleanup,within} from "@testing-library/react";
import {RequestQueue} from "../RequestQueue";
import {StockList,type StockSummary} from "../StockControls";
afterEach(cleanup);

describe("club module status and action cues",()=>{
 it("shows readable state labels and deadline signals, and labels archived drafts distinctly",()=>{
  const common={category:"Fiktiv",changed:"27.12.2026",material:false,mine:true,archived:false,returnBy:{iso:"2026-12-26",label:"26.12.2026",expired:true,today:false}};
  render(<RequestQueue initial="" inbox={false} rows={[
   {...common,id:"rejected",title:"Test Ablehnung",state:"rejected"},
   {...common,id:"submitted",title:"Test Antrag",state:"submitted",returnBy:{iso:"2026-12-27",label:"27.12.2026",expired:false,today:true}},
   {...common,id:"archive",title:"Test Archiv",state:"draft",archived:true},
  ]}/>);
  expect(screen.getByText("Abgelehnt",{selector:"span"})).toHaveAttribute("data-sce-status-tone","danger");
  expect(screen.getByText("Eingereicht",{selector:"span"})).toHaveAttribute("data-sce-status-tone","open");
  expect(screen.getByText(/Frist verstrichen/)).toHaveAttribute("data-sce-status-tone","danger");
  expect(screen.getByText("Rückgabe heute").closest("span")).toHaveAttribute("data-sce-status-tone","waiting");
  expect(screen.queryByText("Test Archiv")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox",{name:"Antragsstatus"}),{target:{value:"archive"}});
  expect(screen.getByText("Archiviert",{selector:"span"})).toHaveAttribute("data-sce-status-tone","neutral");
  expect(screen.getByText("Test Archiv")).toBeInTheDocument();
 });
 it("surfaces overdue returns separately from low stock and preserves read-only inventory",()=>{
  const stock:StockSummary={id:"fictional-stock",title:"Testmaterial",category:"Fiktiv",location:"Testlager",responsible:"Nicht zugewiesen",sample:true,free:2,total:5,repair:1,late:1,soon:1,firstLate:"2026-12-26",firstSoon:"2026-12-28",borrowed:2,low:true,archive:false};
  render(<StockList items={[stock]} canIssue={false}/>);
  const item=within(screen.getByRole("region",{name:"Materialbestand"}));
  expect(item.getByText("Überfällig · 1 Stück")).toHaveAttribute("data-sce-status-tone","danger");
  expect(item.getByText("1 bald fällig")).toHaveAttribute("data-sce-status-tone","waiting");
  expect(item.getByText("Nachbestellen")).toHaveAttribute("data-sce-status-tone","waiting");
  expect(item.getByText("2 / 5 verfügbar")).toBeInTheDocument();
  expect(item.queryByRole("link",{name:/Ausgeben/})).not.toBeInTheDocument();
 });
});
