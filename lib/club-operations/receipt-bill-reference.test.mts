import {describe,it,expect} from "vitest";
import {receiptBillKey,approvedBill,parseBillSelection,createReceiptBillReference,validReceiptBillReference} from "./receipt-bill-reference";
const receipt={cartId:"cart-123",articleId:"stock-1",stockRevision:2};
const bill={id:"bill-1",status:"APPROVED",createdBy:"one",approvedBy:"two",approvedAt:new Date("2026-12-30T12:00:00Z")};
const selected=parseBillSelection("bill-1|APPROVED|2026-12-30T12:00:00.000Z");
describe("documentary physical receipt / approved bill reference",()=>{
  it("uses a namespaced stable id, distinct for every attribution",()=>{
    expect(receiptBillKey(receipt)).toMatch(/^receipt-bill-[a-f0-9]{64}$/);
    expect(receiptBillKey({...receipt,cartId:"cart-456"})).not.toBe(receiptBillKey(receipt));
    expect(receiptBillKey({...receipt,stockRevision:3})).not.toBe(receiptBillKey(receipt));
    expect(()=>receiptBillKey({...receipt,stockRevision:1})).toThrow();
  });
  it("retains an independently approved current invoice without financial amount copies",()=>{
    const ref=createReceiptBillReference(receipt,bill,selected," LS-2026-1 ");
    expect(ref).toEqual({...receipt,type:"team-material-receipt-bill-v1",billId:"bill-1",approvedAt:selected.approvedAt,statusAtMatch:"APPROVED",deliveryReference:"LS-2026-1"});
    expect(validReceiptBillReference(ref)).toBe(true);
    expect(validReceiptBillReference({...ref,owner:"trainer"})).toBe(false);
    expect(createReceiptBillReference({...receipt,owner:"trainer"} as typeof receipt,bill,selected,"LS-001")).not.toHaveProperty("owner");
    expect(approvedBill({...bill,status:"PAID"})).toBe(true);
  });
  it("rejects new, void, self-approved and stale bill snapshots",()=>{
    for(const status of ["PENDING","VOID","PAID"])expect(()=>createReceiptBillReference(receipt,{...bill,status},selected,"LS-001")).toThrow();
    expect(()=>createReceiptBillReference(receipt,{...bill,approvedBy:"one"},selected,"LS-001")).toThrow();
    expect(()=>createReceiptBillReference(receipt,{...bill,approvedAt:null},selected,"LS-001")).toThrow();
    expect(()=>createReceiptBillReference(receipt,bill,{...selected,id:"foreign"},"LS-001")).toThrow();
  });
  it("rejects malformed references and selections",()=>{
    for(const x of ["","a","LS\n001","x".repeat(101)])expect(()=>createReceiptBillReference(receipt,bill,selected,x)).toThrow();
    for(const x of ["bill-1|PENDING|2026-12-30T12:00:00.000Z","bill-1|APPROVED|yesterday","bill-1|APPROVED|2026-12-30T12:00:00.000Z|extra"])expect(()=>parseBillSelection(x)).toThrow();
  });
});
