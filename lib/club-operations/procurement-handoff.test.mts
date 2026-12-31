import {describe,it,expect} from "vitest";
import {procurementHandoff,parseHandoffFilter,summarizeHandoffs,searchHandoffRows,receiptHandoffQueue,parseReceiptHandoffFilter,pageHandoffRows,pageReceiptRows,parseHandoffPage} from "./procurement-handoff";
const scope={current:true,custodian:{id:"synthetic"}};
const base={remaining:4,maximum:2,eligible:true,consumable:false,canRoute:true,missing:2,reviewedShortage:0,reviewedStockRevision:0,receiptPlanQuantity:0};
describe("procurement role handoff",()=>{
 it("prioritizes stock, then actual current shortage and existing planning evidence",()=>{
  expect(procurementHandoff(scope,base)).toBe("stock");
  const shortage={...base,maximum:0,missing:4};
  expect(procurementHandoff(scope,shortage)).toBe("shortage");
  const planned={...shortage,reviewedShortage:4,reviewedStockRevision:3};
  expect(procurementHandoff(scope,planned)).toBe("planning");
  expect(procurementHandoff(scope,{...planned,receiptPlanQuantity:1})).toBe("receipt");
  expect(procurementHandoff(scope,{...planned,missing:3})).toBe("shortage");
  expect(procurementHandoff(scope,{...planned,maximum:1})).toBe("stock");
 });
 it("does not give a stale or unassigned row a current action",()=>{
  for(const line of [base,{...base,eligible:false},{...base,consumable:true},{...base,canRoute:false,maximum:0}])expect(procurementHandoff({...scope,current:false},line)).toBe("review");
  expect(procurementHandoff({...scope,custodian:null},base)).toBe("review");
  expect(procurementHandoff(scope,{...base,consumable:true})).toBe("review");
  expect(procurementHandoff(scope,{...base,remaining:0,maximum:0})).toBe("done");
 });
 it("counts only positions, not mixed article quantities, with safe unknown filter",()=>{
  expect(summarizeHandoffs([{...scope,lines:[base,{...base,maximum:0,missing:4}]},{...scope,current:false,lines:[base]}])).toEqual({all:3,stock:1,shortage:1,planning:0,receipt:0,review:1,done:0});
  expect(parseHandoffFilter("unknown")).toBe("all");
  expect(parseHandoffFilter("planning")).toBe("planning");
 });
 it("searches existing authorized row and article labels without altering source",()=>{
  const rows=[{team:"F2",season:"2026/27",lines:[{title:"Bälle"},{title:"Leibchen"}]},{team:"D1",season:"2026/27",lines:[{title:"Leibchen"}]}];
  expect(searchHandoffRows(rows," bÄLLE ")).toEqual([{team:"F2",season:"2026/27",lines:[{title:"Bälle"}]}]);
  expect(searchHandoffRows(rows,"D1")).toEqual([rows[1]]);
  expect(searchHandoffRows(rows,"private foreign")).toEqual([]);
  expect(rows[0].lines).toHaveLength(2);
 });
 it("separates unlinked, current verified and invalid documentary receipts without implying payment",()=>{
  const row={team:"F2",season:"2026/27",title:"Material"};
  const rows=[{...row,reference:null},{...row,reference:{valid:true,number:"BILL-1"}},{...row,reference:{valid:false,number:"BILL-2"}}];
  expect(receiptHandoffQueue(rows,"","review")).toEqual({counts:{all:3,unlinked:1,verified:1,review:1},rows:[rows[2]]});
  expect(receiptHandoffQueue(rows,"bill-1","all").rows).toEqual([rows[1]]);
  expect(parseReceiptHandoffFilter("void")).toBe("all");
 });
 it("paginates actual line positions in stable cart order without changing the full count",()=>{
  const rows=[{id:"a",lines:Array.from({length:17},(_,i)=>i)},{id:"b",lines:Array.from({length:20},(_,i)=>i+17)}];
  const first=pageHandoffRows(rows,1),second=pageHandoffRows(rows,2);
  expect(first).toMatchObject({page:1,pages:2,total:37});
  expect(first.rows.map(r=>r.lines.length)).toEqual([17,8]);
  expect(second.rows).toEqual([{id:"b",lines:rows[1].lines.slice(8)}]);
  expect(pageHandoffRows(rows,999)).toEqual(second);
  expect(parseHandoffPage("x")).toBe(1);
  expect(pageReceiptRows(Array.from({length:31},(_,i)=>i),2).rows).toEqual([25,26,27,28,29,30]);
 });
});
