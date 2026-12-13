// @vitest-environment jsdom
import {expect,it,vi,afterEach} from "vitest";
import {render, fireEvent, cleanup} from "@testing-library/react";
import {ageingBand} from "../ageing";
import {Receivables} from "../Receivables";

vi.mock("../BankLinks",()=>({BankLinks:()=>null}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()}),useSearchParams:()=>new URLSearchParams()}));
afterEach(()=>{cleanup();vi.unstubAllGlobals()});

it("ages only outstanding balances by calendar day, including boundary dates",()=>{
  const day="2026-12-13";
  const classify=(days:number,status="OPEN")=>ageingBand({status,dueOn:new Date(Date.parse(day)-days*86400000).toISOString().slice(0,10)},day);
  expect([-1,0,1,30,31,60,61,90,91].map(x=>classify(x))).toEqual([null,null,"1–30 Tage","1–30 Tage","31–60 Tage","31–60 Tage","61–90 Tage","61–90 Tage","Über 90 Tage"]);
  expect(classify(99,"PAID")).toBeNull();
  expect(classify(99,"VOID")).toBeNull();
});

it("previews a bank file, isolates exceptions and discards without booking",async()=>{
 const api=vi.fn(async()=>({ok:true,json:async()=>({token:"test",lines:[
   {amountMinor:5600,reference:"A",reason:"",number:"Matched"},
   {amountMinor:7800,reference:"B",reason:"Betrag abweichend",number:"Review"}
 ]})}));
 vi.stubGlobal("fetch",api);
 const ui=render(<Receivables bankOnly tenantId="club" day="2026-12-13" rows={[]} filter=""/>);
 fireEvent.drop(ui.getByLabelText("Kontoauszug wählen"),{dataTransfer:{files:[new File(["<test/>"],"test.xml")]}});
 fireEvent.click(await ui.findByText("Nur Abweichungen anzeigen"));
 expect(ui.queryByText("Matched")).toBeNull();
 expect(ui.getByText("Review")).toBeTruthy();
 expect(ui.queryByText(/Treffer verbuchen/)).toBeNull();
 fireEvent.click(ui.getByText("Alle Buchungen anzeigen"));
 expect(ui.getByText("Matched")).toBeTruthy();
 fireEvent.click(ui.getByText("Vorschau verwerfen"));
 expect(ui.queryByText("Review")).toBeNull();
 expect(api).toHaveBeenCalledTimes(1);
});
