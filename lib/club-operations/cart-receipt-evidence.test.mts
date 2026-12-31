import {describe,it,expect} from "vitest";
import {book,type Inventory} from "./inventory";
import {cartCatalogue,cartLines,type TeamOrderCart} from "./team-order-cart";
import {reviewCartShortage} from "./team-order-fulfilment";
import {receiptDelta,receiptAllocated,receiptCapacity,attachReceiptEvidence,type StockRevision} from "./cart-receipt-evidence";
const body:Inventory={title:"Ball",category:"Training",location:"",note:"",minimum:0,archived:false,detail:"",stock:{total:0,repair:0,loans:{}},kitTargets:[{teamSeasonId:"s",minimum:1,target:5}]};
const row={id:"ball",revision:1,body};
const requested:TeamOrderCart={type:"team-material-cart-v1",orderOwner:"trainer",teamId:"t",teamSeasonId:"s",cartState:"submitted",lines:cartLines(cartCatalogue([row],"t","s"),[{id:"ball",revision:1,quantity:4}])};
const cart=reviewCartShortage(requested,row);
const before:StockRevision={revision:1,body,action:"Erfasst",changed:new Date("2026-12-31T00:00:00Z")};
const after:StockRevision={revision:2,body:book(body,"receive",3,"","","2026-12-31"),action:"Zugang · 3",changed:new Date("2026-12-31T01:00:00Z")};
describe("exact physical receipt evidence",()=>{
  it("accepts only a canonical actual incoming stock movement",()=>{
    expect(receiptDelta(before,after)).toBe(3);
    expect(receiptDelta(before,{...after,action:"Inventur · frei 0 → 3"})).toBe(0);
    expect(receiptDelta(before,{...after,revision:3})).toBe(0);
    expect(receiptDelta(before,{...after,body:{...after.body,title:"Other"}})).toBe(0);
  });
  it("preserves physical stock and tracks partial reviewed quantity without double attribution",()=>{
    const next=attachReceiptEvidence(cart,"ball",2,2,3,0);
    expect(next.lines[0].receiptLinks).toEqual([{stockRevision:2,reviewStockRevision:1,quantity:2}]);
    expect(receiptAllocated([next],"ball",2)).toBe(2);
    expect(receiptCapacity(cart.lines[0],2,3,2)).toBe(1);
    expect(()=>attachReceiptEvidence(cart,"ball",2,2,3,2)).toThrow();
    expect(()=>attachReceiptEvidence(next,"ball",2,1,3,2)).toThrow();
    expect(cart.lines[0].receiptLinks).toBeUndefined();expect(after.body.stock.total).toBe(3);
  });
});
