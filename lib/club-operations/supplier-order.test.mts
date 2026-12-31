import {describe,it,expect} from "vitest";
import {approvedCommitment,recordExternalOrder,receiveSupplierOrder,remainingOrder,overlapsOpenOrder,restoreSupplierOrder,replaySupplierOrder,type ApprovedCommitment} from "./supplier-order";
const commitment:ApprovedCommitment={id:"commitment-a",partyReference:"supplier-a",economicObligationKey:"order-a",currency:"CHF",amountMinor:10800,lifecycleStatus:"ACTIVE",approvalStatus:"APPROVED",approvalPolicyEnabledSnapshot:true,approvalThresholdMinorSnapshot:5000,approvalPolicyCurrencySnapshot:"CHF"};
const allocations=[{article:"sku-a",cartId:"cart-a",cartRevision:3,stockRevisionAtOrder:5,reviewStockRevision:4,quantity:4}];
const inputs={supplier:{id:"supplier-a",version:2},demand:[{article:"sku-a",title:"Trikot",quantity:2},{article:"sku-a",title:"Trikot",quantity:2}],quote:[{article:"sku-a",netMinor:10000,taxMinor:800}],commitment,externalOrderReference:"External-123"};
describe("approved external order and physical receipts",()=>{
 it("uses an exact active matching commitment, combines the central stock article only once",()=>{
  const o=recordExternalOrder(inputs);expect(o.articles).toEqual([{article:"sku-a",title:"Trikot",ordered:4,received:0,netMinor:10000,taxMinor:800}]);
  expect(()=>recordExternalOrder({...inputs,commitment:{...commitment,partyReference:"other"}})).toThrow();
  expect(()=>recordExternalOrder({...inputs,commitment:{...commitment,lifecycleStatus:"DRAFT"}})).toThrow();
  expect(()=>recordExternalOrder({...inputs,quote:[{article:"sku-a",netMinor:9999,taxMinor:800}]})).toThrow();
  expect(()=>recordExternalOrder({...inputs,quote:[...inputs.quote,...inputs.quote]})).toThrow();
 });
 it("requires a valid policy snapshot for NOT_REQUIRED",()=>{
  expect(approvedCommitment({...commitment,approvalStatus:"NOT_REQUIRED"},"supplier-a")).toBe(false);
  expect(approvedCommitment({...commitment,approvalStatus:"NOT_REQUIRED",approvalThresholdMinorSnapshot:20000},"supplier-a")).toBe(true);
  expect(approvedCommitment({...commitment,approvalStatus:"NOT_REQUIRED",approvalPolicyEnabledSnapshot:null},"supplier-a")).toBe(false);
 });
 it("keeps partial backorder, exact stock revision and duplicate receipt rejection",()=>{
  const o=recordExternalOrder(inputs);const p=receiveSupplierOrder(o,allocations,"delivery-1",[{article:"sku-a",cartId:"cart-a",quantity:2,stockRevision:6}]);
  expect(remainingOrder(p)).toEqual([{article:"sku-a",ordered:4,received:2,open:2}]);expect(o.articles[0].received).toBe(0);
  expect(()=>receiveSupplierOrder(p,allocations,"delivery-1",[{article:"sku-a",cartId:"cart-a",quantity:2,stockRevision:7}])).toThrow();
  expect(()=>receiveSupplierOrder(p,allocations,"delivery-2",[{article:"sku-a",cartId:"cart-a",quantity:3,stockRevision:7}])).toThrow();
  expect(()=>receiveSupplierOrder(p,allocations,"renamed-reference",[{article:"sku-a",cartId:"cart-a",quantity:2,stockRevision:6}])).toThrow();
  expect(()=>receiveSupplierOrder(o,allocations,"before-order",[{article:"sku-a",cartId:"cart-a",quantity:2,stockRevision:5}])).toThrow();
  expect(()=>receiveSupplierOrder(o,allocations,"other-cart",[{article:"sku-a",cartId:"cart-other",quantity:2,stockRevision:6}])).toThrow();
  expect(()=>receiveSupplierOrder(p,allocations,"delivery-2",[{article:"sku-a",cartId:"cart-a",quantity:2,stockRevision:0}])).toThrow();
  expect(remainingOrder(receiveSupplierOrder(p,allocations,"delivery-2",[{article:"sku-a",cartId:"cart-a",quantity:2,stockRevision:7}]))[0].open).toBe(0);
 });
});
describe("immutable physical history",()=>{
 const identity={supplierId:"supplier-a",commitmentId:commitment.id,obligationKey:commitment.economicObligationKey,currency:"CHF",externalOrderReference:inputs.externalOrderReference,amountMinor:10800};
 const base=()=>restoreSupplierOrder({schema:1,order:recordExternalOrder(inputs),allocations},identity);
 const first={revision:1,body:{kind:"receipt",reference:"delivery-1",lines:[{article:"sku-a",cartId:"cart-a",stockRevision:6,quantity:2}]}};
 const second={revision:2,body:{...first.body,reference:"delivery-2",lines:[{article:"sku-a",cartId:"cart-a",stockRevision:7,quantity:2}]}};
 it("rejects mismatched persistence and duplicate allocation",()=>{
  const stored={schema:1,order:recordExternalOrder(inputs),allocations};
  expect(()=>restoreSupplierOrder(stored,{...identity,amountMinor:10799})).toThrow();
  expect(()=>restoreSupplierOrder({...stored,allocations:[...allocations,...allocations]},identity)).toThrow();
  expect(()=>restoreSupplierOrder({...stored,allocations:[{...allocations[0],quantity:3}]},identity)).toThrow();
 });
 it("replays partial evidence and closes physical delivery only",()=>{
  expect(replaySupplierOrder(base(),[first])).toMatchObject({complete:false,revision:1,order:{articles:[{received:2}]}});
  expect(replaySupplierOrder(base(),[first,second])).toMatchObject({complete:true,revision:2,order:{articles:[{received:4}]}});
  expect(()=>replaySupplierOrder(base(),[first,{...first,revision:2}])).toThrow();
  expect(()=>replaySupplierOrder(base(),[second])).toThrow();
  expect(()=>replaySupplierOrder(base(),[first,second,{...second,revision:3}])).toThrow();
  expect(()=>replaySupplierOrder(base(),[{revision:1,body:{kind:"invoice"}}])).toThrow();
 });
 it("rejects overlapping open stock pool and previously ordered review",()=>{
  const newReview={...allocations[0],reviewStockRevision:6,stockRevisionAtOrder:7};
  const otherCart={...newReview,cartId:"cart-b"};
  expect(overlapsOpenOrder(replaySupplierOrder(base(),[first]),[otherCart])).toBe(true);
  const complete=replaySupplierOrder(base(),[first,second]);
  expect(overlapsOpenOrder(complete,allocations)).toBe(true);
  expect(overlapsOpenOrder(complete,[newReview])).toBe(false);
  expect(overlapsOpenOrder(complete,[otherCart])).toBe(false);
 });
});
