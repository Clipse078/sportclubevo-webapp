/** CR066: pure external order and physical receipt evidence reconciliation. Canonical
 * inventory receipts are already booked by the stock workflow; this module
 * never posts a second movement, purchase, approval or financial actual. */
export type OrderArticle={article:string;title:string;ordered:number;received:number;netMinor:number;taxMinor:number};
export type CanonicalCartReceipt={article:string;cartId:string;stockRevision:number;quantity:number};
export type OrderAllocation={article:string;cartId:string;cartRevision:number;stockRevisionAtOrder:number;reviewStockRevision:number;quantity:number};
export type SupplierOrder={supplierId:string;supplierVersion:number;commitmentId:string;obligationKey:string;currency:string;externalOrderReference:string;articles:OrderArticle[];deliveryReferences:string[];receiptEvidence:CanonicalCartReceipt[]};
export type QuoteLine={article:string;netMinor:number;taxMinor:number};
export type ApprovedCommitment={id:string;partyReference:string|null;economicObligationKey:string;currency:string;amountMinor:number;lifecycleStatus:string;approvalStatus:string;approvalPolicyEnabledSnapshot:boolean|null;approvalThresholdMinorSnapshot:number|null;approvalPolicyCurrencySnapshot:string|null};
const limit=2147483647;
const identifier=(s:unknown):s is string=>typeof s==="string"&&/^[-\w]{1,110}$/.test(s);
const amount=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=limit;
const quantity=(v:unknown):v is number=>amount(v)&&v>0&&v<=100000;
const label=(v:unknown):v is string=>typeof v==="string"&&v.trim()===v&&v.length>0&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v);
const currency=(v:unknown):v is string=>typeof v==="string"&&/^[A-Z]{3}$/.test(v);
const sum=(xs:number[])=>{const n=xs.reduce((a,b)=>a+b,0);if(!amount(n))throw Error("amount");return n};
export function approvedCommitment(c:ApprovedCommitment,supplierId:string){
  if(!identifier(c.id)||!identifier(supplierId)||c.partyReference!==supplierId||!label(c.economicObligationKey)||!currency(c.currency)||!amount(c.amountMinor)||c.amountMinor===0||c.lifecycleStatus!=="ACTIVE")return false;
  if(c.approvalStatus==="APPROVED")return true;
  return c.approvalStatus==="NOT_REQUIRED"&&(c.approvalPolicyEnabledSnapshot===false||
    (c.approvalPolicyEnabledSnapshot===true&&c.approvalPolicyCurrencySnapshot===c.currency&&amount(c.approvalThresholdMinorSnapshot)&&c.amountMinor<c.approvalThresholdMinorSnapshot));
}
export function recordExternalOrder(input:{supplier:{id:string;version:number};demand:{article:string;title:string;quantity:number}[];quote:QuoteLine[];commitment:ApprovedCommitment;externalOrderReference:string}):SupplierOrder{
  const {supplier,demand,quote,commitment,externalOrderReference}=input;
  if(!identifier(supplier.id)||!amount(supplier.version)||!approvedCommitment(commitment,supplier.id)||!label(externalOrderReference)||!Array.isArray(demand)||!demand.length||demand.length>100||!Array.isArray(quote)||quote.length>100)throw Error("order");
  const combined=new Map<string,{title:string;ordered:number}>();
  for(const line of demand){
    if(!identifier(line.article)||!label(line.title)||!quantity(line.quantity))throw Error("demand");
    const previous=combined.get(line.article);
    if(previous&&previous.title!==line.title)throw Error("title");
    const ordered=(previous?.ordered??0)+line.quantity;if(!quantity(ordered))throw Error("quantity");
    combined.set(line.article,{title:line.title,ordered});
  }
  if(combined.size!==quote.length||quote.some(q=>!q||!identifier(q.article))||new Set(quote.map(q=>q.article)).size!==quote.length)throw Error("quote");
  const articles:OrderArticle[]=quote.map(q=>{
    const line=combined.get(q.article);
    if(!line||!amount(q.netMinor)||!amount(q.taxMinor)||!amount(q.netMinor+q.taxMinor))throw Error("quote");
    return {article:q.article,title:line.title,ordered:line.ordered,received:0,netMinor:q.netMinor,taxMinor:q.taxMinor}
  });
  if(sum(articles.map(a=>a.netMinor+a.taxMinor))!==commitment.amountMinor)throw Error("commitment amount");
  return {supplierId:supplier.id,supplierVersion:supplier.version,commitmentId:commitment.id,obligationKey:commitment.economicObligationKey,currency:commitment.currency,externalOrderReference,articles,deliveryReferences:[],receiptEvidence:[]};
}
/** Accept only links from the authoritative tenant cart's existing receiptLinks.
 * The server must read the immutable canonical evidence in its transaction.
 * Every cart+article+stock revision identity is consumed at most once. */
export function receiveSupplierOrder(order:SupplierOrder,allocations:OrderAllocation[],deliveryReference:string,lines:CanonicalCartReceipt[]){
  if(!label(deliveryReference)||order.deliveryReferences.includes(deliveryReference)||order.deliveryReferences.length>=100||!Array.isArray(lines)||!lines.length||lines.length>100||!Array.isArray(allocations)||allocations.length>100)throw Error("receipt");
  const articles=order.articles.map(a=>({...a}));
  const evidence=[...order.receiptEvidence];
  const key=(l:CanonicalCartReceipt)=>l.cartId+":"+l.article+":"+l.stockRevision;
  for(const line of lines){
    if(!identifier(line.cartId)||!identifier(line.article)||!quantity(line.quantity)||!amount(line.stockRevision)||line.stockRevision<1||evidence.some(l=>key(l)===key(line)))throw Error("receipt identity");
    const a=articles.find(x=>x.article===line.article);
    const matching=allocations.filter(x=>x.article===line.article&&x.cartId===line.cartId);
    if(!a||matching.length!==1)throw Error("allocation");
    const plan=matching[0],previous=evidence.filter(l=>l.article===line.article&&l.cartId===line.cartId).reduce((n,x)=>n+x.quantity,0);
    if(!quantity(plan.quantity)||!amount(plan.stockRevisionAtOrder)||line.stockRevision<=plan.stockRevisionAtOrder||line.stockRevision<=plan.reviewStockRevision||line.quantity>plan.quantity-previous||line.quantity>a.ordered-a.received)throw Error("receipt quantity");
    evidence.push({...line});a.received+=line.quantity;
  }
  return {...order,articles,deliveryReferences:[...order.deliveryReferences,deliveryReference],receiptEvidence:evidence};
}
export function remainingOrder(order:SupplierOrder){return order.articles.map(a=>({article:a.article,ordered:a.ordered,received:a.received,open:a.ordered-a.received}));}
export type StoredSupplierOrder={schema:1;order:SupplierOrder;allocations:OrderAllocation[]};
export type SupplierOrderState={order:SupplierOrder;allocations:OrderAllocation[];complete:boolean;revision:number};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function restoreSupplierOrder(body:unknown,identity:{supplierId:string;commitmentId:string;obligationKey:string;currency:string;externalOrderReference:string;amountMinor:number}):StoredSupplierOrder{
  if(!object(body)||body.schema!==1||!object(body.order)||!Array.isArray(body.allocations)||body.allocations.length<1||body.allocations.length>100)throw Error("order body");
  const o=body.order;
  if(o.supplierId!==identity.supplierId||o.commitmentId!==identity.commitmentId||o.obligationKey!==identity.obligationKey||o.currency!==identity.currency||o.externalOrderReference!==identity.externalOrderReference||!amount(o.supplierVersion)||!Array.isArray(o.articles)||!Array.isArray(o.deliveryReferences)||o.deliveryReferences.length||!Array.isArray(o.receiptEvidence)||o.receiptEvidence.length)throw Error("order identity");
  const demand:{article:string;title:string;quantity:number}[]=[],quote:QuoteLine[]=[];
  for(const a of o.articles){
    if(!object(a)||!identifier(a.article)||!label(a.title)||!quantity(a.ordered)||a.received!==0||!amount(a.netMinor)||!amount(a.taxMinor))throw Error("order article");
    demand.push({article:a.article,title:a.title,quantity:a.ordered});quote.push({article:a.article,netMinor:a.netMinor,taxMinor:a.taxMinor});
  }
  const order=recordExternalOrder({supplier:{id:identity.supplierId,version:o.supplierVersion},demand,quote,commitment:{id:identity.commitmentId,partyReference:identity.supplierId,economicObligationKey:identity.obligationKey,currency:identity.currency,amountMinor:identity.amountMinor,lifecycleStatus:"ACTIVE",approvalStatus:"APPROVED",approvalPolicyEnabledSnapshot:null,approvalThresholdMinorSnapshot:null,approvalPolicyCurrencySnapshot:null},externalOrderReference:identity.externalOrderReference});
  const allocations:OrderAllocation[]=[];
  for(const a of body.allocations){
    if(!object(a)||!identifier(a.article)||!identifier(a.cartId)||!quantity(a.cartRevision)||!quantity(a.stockRevisionAtOrder)||!quantity(a.reviewStockRevision)||a.reviewStockRevision>a.stockRevisionAtOrder||!quantity(a.quantity)||!order.articles.some(x=>x.article===a.article)||allocations.some(x=>x.article===a.article&&x.cartId===a.cartId))throw Error("order allocation");
    allocations.push({article:a.article,cartId:a.cartId,cartRevision:a.cartRevision,stockRevisionAtOrder:a.stockRevisionAtOrder,reviewStockRevision:a.reviewStockRevision,quantity:a.quantity});
  }
  if(order.articles.some(a=>allocations.filter(l=>l.article===a.article).reduce((n,l)=>n+l.quantity,0)!==a.ordered))throw Error("order allocation quantity");
  return {schema:1,order,allocations};
}
export function replaySupplierOrder(stored:StoredSupplierOrder,events:{revision:number;body:unknown}[]):SupplierOrderState{
 if(events.length>100)throw Error("order history");
 let order=stored.order;
 for(const [i,event] of events.entries()){
  if(event.revision!==i+1||!object(event.body)||event.body.kind!=="receipt"||!label(event.body.reference)||!Array.isArray(event.body.lines)||order.articles.every(a=>a.received===a.ordered))throw Error("receipt history");
  order=receiveSupplierOrder(order,stored.allocations,event.body.reference,event.body.lines as CanonicalCartReceipt[]);
 }
 return {order,allocations:stored.allocations,complete:order.articles.every(a=>a.received===a.ordered),revision:events.length};
}
export function overlapsOpenOrder(state:SupplierOrderState,allocations:OrderAllocation[]){
 // Until all existing physical receipts are accounted for, don't promise more
 // of the same shared stock pool. The same review can never be ordered twice.
 return state.allocations.some(a=>allocations.some(b=>a.article===b.article&&
   (!state.complete||(a.cartId===b.cartId&&a.reviewStockRevision===b.reviewStockRevision))));
}
