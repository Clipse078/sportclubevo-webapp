"use server";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext } from "./access";
import { currentOperationAuthority, concurrentOperation } from "./mutation-authority";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import {currentTrainerAllocationWhere} from "@/lib/teams/current-trainer-scope";
import {validOrderCart,type TeamOrderCart} from "./team-order-cart";
import { buildSupplierDraft,demandLines,reservationRequestIds,reviewedDemandLines,type Choice,type SupplierParty,type DemandLine,type DemandReservation } from "./supplier-draft";
import type {Inventory} from "./inventory";
import {Prisma} from "@prisma/client";
import {canReadFinanceCommitmentPolicy,canViewFinanceCommitments,canManageFinanceCommitments} from "@/lib/finance/commitment/finance-commitment-authorization";
import {loadFinanceCommitmentApprovalPolicyReadModel} from "@/lib/finance/services/finance-commitment-approval-policy-service";
import {parseSupplierQuote,assessSupplierQuote,type SupplierQuoteResult} from "./supplier-quote-policy";
import {recordExternalOrder,approvedCommitment,restoreSupplierOrder,replaySupplierOrder,receiveSupplierOrder,overlapsOpenOrder,type OrderAllocation,type QuoteLine,type CanonicalCartReceipt,type SupplierOrderState} from "./supplier-order";
import {receiptDelta,type StockRevision} from "./cart-receipt-evidence";
import {receiptBillKey,validReceiptBillReference,approvedBill} from "./receipt-bill-reference";
import {isIso4217Currency} from "@/lib/finance/tenant-scope";
import type {OrderRegister,ReceiptChoice,OrderSummary} from "./supplier-order-view";
import type {FinanceAuthContext} from "@/lib/finance/finance-authorization";
async function authority(db:Prisma.TransactionClient,t:string,user:string){
  if(!await currentOperationAuthority(db,t,user,{material:true,teams:true}))return false;
  const tenant=await db.tenant.findFirst({where:{id:t,status:"ACTIVE"},select:{key:true}});
  if(!tenant)return false;
  const rights=await readFreshRecordSources(db,{tenantId:t,tenantKey:tenant.key,userId:user});
  return Boolean(rights&&[P.FINANCE_VIEW,P.FINANCE_ADMIN].every(key=>!rights.denied.has(key)&&(rights.tenant.includes(key)||rights.platform.includes(key))));
}
export async function canPreviewSupplierDraft(t:string,user:string){
  const ctx=await inventoryContext();
  return ctx.t===t&&ctx.user===user&&ctx.teams&&await authority(prisma,t,user);
}
type Snapshot={lines:DemandLine[];suppliers:SupplierParty[]};
async function snapshot(db:Prisma.TransactionClient,t:string,user:string):Promise<Snapshot|null>{
  if(!await authority(db,t,user))return null;
  const [rows,suppliers,seasons]=await Promise.all([
    db.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest WHERE NOT (body @> '{"archived":true}'::jsonb) AND NOT (body @> '{"sample":true}'::jsonb) AND COALESCE(body->>'trackingMode','quantity')='quantity' AND body ? 'kitTargets' LIMIT 1001`,
    db.clubFinanceParty.findMany({where:{tenantId:t,supplier:true,archived:false},select:{id:true,name:true,version:true},orderBy:[{name:"asc"},{id:"asc"}],take:501}),
    db.teamSeason.findMany({where:{status:"ACTIVE",team:{tenantId:t,isActive:true}},select:{id:true,teamId:true,team:{select:{name:true}},season:{select:{name:true}}},take:501})
  ]);
  if(rows.length>1000||suppliers.length>500||seasons.length>500)return null;
  try{
    const ids=reservationRequestIds(rows);
    const holds=ids.length?await db.$queryRaw<DemandReservation[]>`
      SELECT id,COALESCE(body->>'state'='submitted' AND NOT (body @> '{"archived":true}'::jsonb)
        AND NULLIF(body->>'owner','') IS NOT NULL AND NULLIF(body->>'reviewer','') IS NOT NULL
        AND body->>'owner'<>body->>'reviewer'
        AND (NULLIF(body->>'assignedReviewer','') IS NULL OR body->>'assignedReviewer'=body->>'reviewer'),false) AS "workflowValid",
        jsonb_strip_nulls(jsonb_build_object('article',body#>'{material,article}','title',body#>'{material,title}',
          'team',body#>'{material,team}','teamName',body#>'{material,teamName}','teamSeasonId',body#>'{material,teamSeasonId}',
          'quantity',body#>'{material,quantity}','due',body#>'{material,due}',
          'reservationId',body#>'{material,reservationId}','shortage',body#>'{material,shortage}')) AS material
      FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${t} AND kind='request' AND id IN (${Prisma.join(ids)}) ORDER BY id,revision DESC) latest`: [];
    return {suppliers,lines:demandLines(rows,seasons.map(s=>({id:s.id,teamId:s.teamId,team:s.team.name,season:s.season.name})),holds)};
  }catch{return null;}
}
export async function loadSupplierDraft(t:string,user:string){
  if(!await canPreviewSupplierDraft(t,user))return null;
  const result=await prisma.$transaction(tx=>snapshot(tx,t,user),{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:null;
}
export async function previewSupplierDraft(t:string,user:string,choices:Choice[]){
  if(!Array.isArray(choices)||choices.length>100||!await canPreviewSupplierDraft(t,user))return {ok:false as const,message:"Berechtigung oder Auswahl prüfen."};
  const result=await prisma.$transaction(async tx=>{
    const source=await snapshot(tx,t,user);
    if(!source)return {ok:false as const,message:"Bedarf nicht verfügbar."};
    try{return {ok:true as const,groups:buildSupplierDraft(source.lines,source.suppliers,choices)}}catch{return {ok:false as const,message:"Bedarf, Lagerbestand oder Lieferant geändert. Bitte neu laden und prüfen."};}
  },{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:{ok:false as const,message:"Berechtigung geändert."};
}

async function reviewedSnapshot(db:Prisma.TransactionClient,t:string,user:string):Promise<Snapshot|null>{
  if(!await authority(db,t,user))return null;
  const [carts,suppliers,tenant]=await Promise.all([
    db.$queryRaw<{id:string;revision:number;body:TeamOrderCart}[]>`SELECT id,revision,body FROM (SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' ORDER BY id,revision DESC) latest WHERE body->>'type'='team-material-cart-v1' AND body->>'cartState'='reviewed' LIMIT 501`,
    db.clubFinanceParty.findMany({where:{tenantId:t,supplier:true,archived:false},select:{id:true,name:true,version:true},orderBy:[{name:"asc"},{id:"asc"}],take:501}),
    db.tenant.findUnique({where:{id:t},select:{key:true}})
  ]);
  if(!tenant||carts.length>500||suppliers.length>500||carts.some(c=>!validOrderCart(c.body)))return null;
  const selected=carts.filter(c=>c.body.lines.some(l=>l.reviewedShortage));
  if(!selected.length)return {lines:[],suppliers};
  const [trainers,seasons]=await Promise.all([
    db.trainerTeamMember.findMany({where:{OR:selected.map(c=>currentTrainerAllocationWhere({tenantId:t,tenantKey:tenant.key,userId:c.body.orderOwner,teamId:c.body.teamId,teamSeasonId:c.body.teamSeasonId}))},select:{teamSeasonId:true,person:{select:{userId:true}}}}),
    db.teamSeason.findMany({where:{id:{in:selected.map(c=>c.body.teamSeasonId)},status:"ACTIVE",team:{tenantId:t,isActive:true}},select:{id:true,teamId:true,team:{select:{name:true}},season:{select:{name:true}}}})
  ]);
  const current=selected.filter(c=>trainers.filter(a=>a.teamSeasonId===c.body.teamSeasonId&&a.person.userId===c.body.orderOwner).length===1);
  const ids=[...new Set(current.flatMap(c=>c.body.lines.filter(l=>l.reviewedShortage).map(l=>l.id)))];
  const rows=ids.length?await db.$queryRaw<{id:string;revision:number;body:Inventory}[]>`SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND id IN (${Prisma.join(ids)}) ORDER BY id,revision DESC`:[];
  try{return {suppliers,lines:reviewedDemandLines(rows,seasons.map(s=>({id:s.id,teamId:s.teamId,team:s.team.name,season:s.season.name})),current)}}catch{return null;}
}
export async function loadReviewedSupplierDraft(t:string,user:string){
  if(!await canPreviewSupplierDraft(t,user))return null;
  const result=await prisma.$transaction(tx=>reviewedSnapshot(tx,t,user),{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:null;
}
export async function previewReviewedSupplierDraft(t:string,user:string,choices:Choice[]){
  if(!Array.isArray(choices)||choices.length>100||!await canPreviewSupplierDraft(t,user))return {ok:false as const,message:"Berechtigung oder Auswahl prüfen."};
  const result=await prisma.$transaction(async tx=>{
    const source=await reviewedSnapshot(tx,t,user);
    if(!source)return {ok:false as const,message:"Bedarf nicht verfügbar."};
    try{return {ok:true as const,groups:buildSupplierDraft(source.lines,source.suppliers,choices)}}catch{return {ok:false as const,message:"Bedarf, Lagerbestand oder Lieferant geändert. Bitte neu laden und prüfen."};}
  },{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)?result:{ok:false as const,message:"Berechtigung geändert."};
}

async function quoteAuthority(db:Prisma.TransactionClient,t:string,user:string):Promise<FinanceAuthContext|null>{
  if(!await authority(db,t,user))return null;
  const tenant=await db.tenant.findFirst({where:{id:t,status:"ACTIVE"},select:{key:true}});
  const rights=tenant?await readFreshRecordSources(db,{tenantId:t,tenantKey:tenant.key,userId:user}):null;
  if(!rights)return null;
  const ctx={tenantId:t,userId:user,permissionKeys:new Set([...rights.tenant,...rights.platform]),deniedPermissionKeys:rights.denied};
  return canReadFinanceCommitmentPolicy(ctx)?ctx:null;
}
/** Read-only, server-authoritative evaluation of the exact current supplier draft.
 * No quote, approval, reservation, obligation or budget record is written. */
export async function previewSupplierQuotePolicy(t:string,user:string,reviewed:boolean,choices:Choice[],supplierId:string,gross:string,currency:string):Promise<SupplierQuoteResult>{
  const unavailable={ok:false as const,message:"Berechtigung, Angebot oder Bedarf prüfen. Es wurde nichts gespeichert."};
  if(typeof reviewed!=="boolean"||typeof supplierId!=="string"||!/^[\w-]{1,110}$/.test(supplierId)||!Array.isArray(choices)||choices.length>100||!await canPreviewSupplierDraft(t,user))return unavailable;
  let quote;
  try{quote=parseSupplierQuote(gross,currency)}catch{return {ok:false,message:"Gültigen Brutto-Angebotsbetrag und ISO-Währung eingeben."};}
  const result=await prisma.$transaction(async tx=>{
    const ctx=await quoteAuthority(tx,t,user);
    if(!ctx)return unavailable;
    const source=await (reviewed?reviewedSnapshot:snapshot)(tx,t,user);
    if(!source)return unavailable;
    try{
      const groups=buildSupplierDraft(source.lines,source.suppliers,choices);
      if(!groups.some(g=>g.supplier.id===supplierId))return unavailable;
      const policy=await loadFinanceCommitmentApprovalPolicyReadModel(tx,ctx);
      return {ok:true as const,assessment:assessSupplierQuote(quote,policy)};
    }catch{return {ok:false as const,message:"Aktuelle Finanzwährung, Richtlinie, Bedarf oder Lieferant prüfen."};}
  },{isolationLevel:"RepeatableRead"});
  return await canPreviewSupplierDraft(t,user)&&await quoteAuthority(prisma,t,user)?result:unavailable;
}

async function orderAuthority(db:Prisma.TransactionClient,t:string,user:string){
  if(!await currentOperationAuthority(db,t,user,{material:true,teams:true,people:true}))return null;
  const ctx=await quoteAuthority(db,t,user);
  return ctx&&canViewFinanceCommitments(ctx)&&canManageFinanceCommitments(ctx)?ctx:null;
}
export async function canManageExternalOrders(t:string,user:string){
  const ctx=await inventoryContext();
  return ctx.t===t&&ctx.user===user&&ctx.teams&&ctx.people&&Boolean(await orderAuthority(prisma,t,user));
}
const commitmentSelect={id:true,title:true,partyReference:true,economicObligationKey:true,currency:true,amountMinor:true,lifecycleStatus:true,approvalStatus:true,approvalPolicyEnabledSnapshot:true,approvalThresholdMinorSnapshot:true,approvalPolicyCurrencySnapshot:true} satisfies Prisma.FinanceCommitmentSelect;
const rowSelect={id:true,commitmentId:true,supplierId:true,obligationKey:true,currency:true,externalOrderReference:true,amountMinor:true,body:true} satisfies Prisma.MaterialSupplierOrderSelect;
const orderFailure={ok:false as const,message:"Freigabe, Angebot, Bedarf oder Lieferant geändert oder bereits zugeordnet. Keine Bestellzuordnung gespeichert."};
async function commitmentPage(tx:Prisma.TransactionClient,t:string,page:number){
    const candidates=await tx.financeCommitment.findMany({where:{tenantId:t,partyReference:{not:null},lifecycleStatus:"ACTIVE",approvalStatus:{in:["APPROVED","NOT_REQUIRED"]}},select:commitmentSelect,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*50,take:51});
    const moreCommitments=candidates.length>50;
    if(moreCommitments)candidates.pop();
    const used=await tx.materialSupplierOrder.findMany({where:{tenantId:t,OR:[{commitmentId:{in:candidates.map(c=>c.id)}},{obligationKey:{in:candidates.map(c=>c.economicObligationKey)}}]},select:{commitmentId:true,obligationKey:true}});
    const commitments=candidates.filter(c=>c.partyReference&&approvedCommitment(c,c.partyReference)&&isIso4217Currency(c.currency)&&!used.some(r=>r.commitmentId===c.id||r.obligationKey===c.economicObligationKey)).map(c=>({id:c.id,title:c.title,supplierId:c.partyReference!,amountMinor:c.amountMinor,currency:c.currency}));
    return {commitments,moreCommitments};
}
export async function loadOrderCommitments(t:string,user:string,page:number){
  if(!Number.isSafeInteger(page)||page<1||page>40000000||!await canManageExternalOrders(t,user))return null;
  const result=await prisma.$transaction(async tx=>{
    if(!await orderAuthority(tx,t,user))return null;
    return commitmentPage(tx,t,page);
  },{isolationLevel:"RepeatableRead"});
  return await canManageExternalOrders(t,user)?result:null;
}
export async function loadExternalOrderRegister(t:string,user:string,page=1):Promise<OrderRegister|null>{
  if(!Number.isSafeInteger(page)||page<1||page>99999999)return null;
  if(!await canManageExternalOrders(t,user))return null;
  const result=await prisma.$transaction(async tx=>{
    if(!await orderAuthority(tx,t,user))return null;
    const rows=await tx.materialSupplierOrder.findMany({where:{tenantId:t},select:rowSelect,orderBy:[{createdAt:"desc"},{id:"asc"}],skip:(page-1)*10,take:11});
    const hasNext=rows.length>10;
    if(hasNext)rows.pop();
    // Load and validate all visible order histories in one bounded batch. The
    // exact same tenant/transaction, per-order limits and fail-closed replay apply.
    const states=await readOrderStates(tx,t,rows);
    if(!states)return null;
    const cartIds=[...new Set([...states.values()].flatMap(state=>state.complete?[]:state.allocations.map(a=>a.cartId)))];
    const pageCarts=new Map((await latestReceiptCarts(tx,t,cartIds)).map(cart=>[cart.id,cart] as const));
    const orders:OrderSummary[]=[];
    for(const row of rows){
      const state=states.get(row.id);
      if(!state)return null;
      const summary=await summarizeOrder(tx,t,row,state,pageCarts);
      if(!summary)return null;
      orders.push(summary);
    }
    return {orders,page,hasNext,...await commitmentPage(tx,t,1)};
  },{isolationLevel:"RepeatableRead"});
  return await canManageExternalOrders(t,user)?result:null;
}
/** Only capture an order already placed externally, against the exact current
 * reviewed shortage and a matching approved commitment; never place an order. */
export async function captureExternalSupplierOrder(t:string,user:string,choices:Choice[],supplierId:string,commitmentId:string,reference:string,quote:QuoteLine[],confirmed:boolean){
  if(confirmed!==true||typeof supplierId!=="string"||!orderIdPattern.test(supplierId)||typeof commitmentId!=="string"||!orderIdPattern.test(commitmentId)||typeof reference!=="string"||!Array.isArray(choices)||!choices.length||choices.length>100||!Array.isArray(quote)||!quote.length||quote.length>100||!await canManageExternalOrders(t,user))return orderFailure;
  try{return await prisma.$transaction(async tx=>{
    if(!await orderAuthority(tx,t,user))return orderFailure;
    const current=await reviewedSnapshot(tx,t,user);if(!current)return orderFailure;
    let group;
    try{
      const groups=buildSupplierDraft(current.lines,current.suppliers,choices);
      if(groups.length!==1||groups[0].supplier.id!==supplierId)return orderFailure;
      group=groups[0];
    }catch{return orderFailure;}
    const locked=await tx.$queryRaw<{id:string}[]> `SELECT id FROM "FinanceCommitment" WHERE "tenantId"=${t} AND id=${commitmentId} FOR SHARE`;
    if(locked.length!==1)return orderFailure;
    const commitment=await tx.financeCommitment.findFirst({where:{tenantId:t,id:commitmentId},select:commitmentSelect});
    if(!commitment||!approvedCommitment(commitment,supplierId)||!isIso4217Currency(commitment.currency))return orderFailure;
    const allocations:OrderAllocation[]=[];
    for(const l of group.lines){
      if(!l.cartId||!l.cartRevision)return orderFailure;
      const [cart]=await tx.$queryRaw<{revision:number;body:TeamOrderCart}[]> `SELECT revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id=${l.cartId} ORDER BY revision DESC LIMIT 1`;
      if(!cart||cart.revision!==l.cartRevision||!validOrderCart(cart.body)||cart.body.cartState!=="reviewed")return orderFailure;
      const line=cart.body.lines.find(x=>x.id===l.article);
      if(!line?.reviewedStockRevision||l.quantity>(line.reviewedShortage??0))return orderFailure;
      allocations.push({article:l.article,cartId:l.cartId,cartRevision:l.cartRevision,stockRevisionAtOrder:l.revision,reviewStockRevision:line.reviewedStockRevision,quantity:l.quantity});
    }
    let order;
    try{order=recordExternalOrder({supplier:group.supplier,demand:group.lines,quote,commitment,externalOrderReference:reference})}catch{return orderFailure;}
    // Validate every page in the same serializable snapshot as the insert.
    let after:string|undefined;
    for(;;){
      const batch:OrderRow[]=await tx.materialSupplierOrder.findMany({
        where:{tenantId:t,...(after?{id:{gt:after}}:{})},orderBy:{id:"asc"},select:rowSelect,take:25,
      });
      if(batch.some(r=>r.commitmentId===commitmentId||r.obligationKey===commitment.economicObligationKey||r.supplierId===supplierId&&r.externalOrderReference.toLowerCase()===reference.toLowerCase()))return orderFailure;
      const states=await readOrderStates(tx,t,batch);
      if(!states)return orderFailure;
      for(const state of states.values())if(overlapsOpenOrder(state,allocations))return orderFailure;
      if(batch.length<25)break;
      after=batch[batch.length-1].id;
    }
    const saved=await tx.materialSupplierOrder.create({data:{tenantId:t,commitmentId,obligationKey:commitment.economicObligationKey,supplierId,externalOrderReference:order.externalOrderReference,currency:order.currency,amountMinor:commitment.amountMinor,body:JSON.parse(JSON.stringify({schema:1,order,allocations})),actor:user},select:{id:true}});
    return {ok:true as const,id:saved.id};
  },{isolationLevel:"Serializable"})}catch(error){if(concurrentOperation(error))return orderFailure;throw error;}
}
type OrderRow={id:string;commitmentId:string;supplierId:string;obligationKey:string;currency:string;externalOrderReference:string;amountMinor:number;body:unknown};
const evidenceFailure={ok:false as const,message:"Berechtigung, Bestellung oder Beleg geändert. Keine Zuordnung gespeichert."};
const orderIdPattern=/^[\w-]{1,110}$/;
const receiptKey=(r:Pick<CanonicalCartReceipt,"cartId"|"article"|"stockRevision">)=>JSON.stringify([r.cartId,r.article,r.stockRevision]);
async function readOrderStates(db:Prisma.TransactionClient,t:string,rows:OrderRow[]){
  const states=new Map<string,SupplierOrderState>();
  if(!rows.length)return states;
  const where={tenantId:t,orderId:{in:rows.map(r=>r.id)}};
  const events=await db.materialSupplierOrderEvent.findMany({where,select:{orderId:true,revision:true,body:true},orderBy:{revision:"asc"},take:rows.length*200+1});
  const claims=await db.materialSupplierReceiptClaim.findMany({where,select:{orderId:true,cartId:true,article:true,stockRevision:true,quantity:true},take:rows.length*1000+1});
  if(events.length>rows.length*200||claims.length>rows.length*1000)return null;
  try{
    for(const row of rows){
      const history=events.filter(e=>e.orderId===row.id);
      const physical=claims.filter(c=>c.orderId===row.id);
      if(history.length>200||physical.length>1000)return null;
      const state=replaySupplierOrder(restoreSupplierOrder(row.body,row),history.map(({revision,body})=>({revision,body})));
      if(physical.length!==state.order.receiptEvidence.length||physical.some(c=>!state.order.receiptEvidence.some(l=>receiptKey(l)===receiptKey(c)&&l.quantity===c.quantity)))return null;
      states.set(row.id,state);
    }
    return states;
  }catch{return null;}
}
async function readOrderState(db:Prisma.TransactionClient,t:string,row:OrderRow){
  return (await readOrderStates(db,t,[row]))?.get(row.id)??null;
}
/** Only existing, explicit cart receipt attributions are eligible. The immutable
 * stock delta is rechecked; no physical stock movement is repeated. */
type ReceiptCart={id:string;revision:number;body:TeamOrderCart};
async function latestReceiptCarts(db:Prisma.TransactionClient,t:string,cartIds:string[]):Promise<ReceiptCart[]>{
  if(!cartIds.length)return [];
  return db.$queryRaw<{id:string;revision:number;body:TeamOrderCart}[]>`SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND id IN (${Prisma.join(cartIds)}) ORDER BY id,revision DESC`;
}
async function canonicalReceiptChoices(db:Prisma.TransactionClient,t:string,state:SupplierOrderState,pageCarts?:ReadonlyMap<string,ReceiptCart>):Promise<ReceiptChoice[]>{
  if(state.complete)return [];
  const cartIds=[...new Set(state.allocations.map(a=>a.cartId))];
  // Isolate each order even when its page shares one transaction-local read.
  // Mutations omit the page snapshot and always validate the current carts.
  const carts=pageCarts?cartIds.flatMap(id=>{const row=pageCarts.get(id);return row?[row]:[]}):await latestReceiptCarts(db,t,cartIds);
  if(carts.some(c=>!validOrderCart(c.body)))return [];
  const candidates:ReceiptChoice[]=[];
  for(const a of state.allocations){
    const cart=carts.find(c=>c.id===a.cartId);
    if(!cart||cart.revision<=a.cartRevision||!["reviewed","completed"].includes(cart.body.cartState))continue;
    const line=cart.body.lines.find(l=>l.id===a.article);
    const article=state.order.articles.find(l=>l.article===a.article);
    if(!line||!article)continue;
    for(const link of line.receiptLinks??[]){
      if(link.reviewStockRevision!==a.reviewStockRevision||link.stockRevision<=a.stockRevisionAtOrder)continue;
      const choice={article:a.article,cartId:a.cartId,stockRevision:link.stockRevision,quantity:link.quantity,title:article.title};
      try{receiveSupplierOrder(state.order,state.allocations,"internal-candidate-"+link.stockRevision,[choice]);}catch{continue;}
      candidates.push(choice);
    }
  }
  if(!candidates.length||candidates.length>100)return [];
  const existing=await db.materialSupplierReceiptClaim.findMany({where:{tenantId:t,OR:candidates.map(c=>({cartId:c.cartId,article:c.article,stockRevision:c.stockRevision}))},select:{cartId:true,article:true,stockRevision:true},take:101});
  const unclaimed=candidates.filter(c=>!existing.some(x=>receiptKey(x)===receiptKey(c)));
  if(!unclaimed.length)return [];
  const pairs=new Map<string,{article:string;revision:number}>();
  for(const c of unclaimed)for(const revision of [c.stockRevision-1,c.stockRevision])pairs.set(JSON.stringify([c.article,revision]),{article:c.article,revision});
  const stock=await db.$queryRaw<(StockRevision&{id:string})[]>`SELECT id,revision,body,action,changed FROM "ClubOperation" WHERE tenant=${t} AND kind='stock' AND (id,revision) IN (${Prisma.join([...pairs.values()].map(p=>Prisma.sql`(${p.article},${p.revision})`))})`;
  return unclaimed.filter(c=>{
    const before=stock.find(r=>r.id===c.article&&r.revision===c.stockRevision-1),after=stock.find(r=>r.id===c.article&&r.revision===c.stockRevision);
    return before&&after&&receiptDelta(before,after)>=c.quantity;
  });
}
async function summarizeOrder(db:Prisma.TransactionClient,t:string,row:OrderRow,state:SupplierOrderState,pageCarts:ReadonlyMap<string,ReceiptCart>):Promise<OrderSummary|null>{
  const receipts=await canonicalReceiptChoices(db,t,state,pageCarts);

  const physical=state.order.receiptEvidence.map(r=>({...r,articleId:r.article}));
  const refs=physical.length?await db.$queryRaw<{id:string;body:unknown}[]> `SELECT id,body FROM "ClubOperation" WHERE tenant=${t} AND kind='request' AND body->>'type'='team-material-receipt-bill-v1' AND id IN (${Prisma.join(physical.map(receiptBillKey))})`:[];
  if(refs.some(r=>!validReceiptBillReference(r.body)||r.id!==receiptBillKey(r.body))||new Set(refs.map(r=>r.id)).size!==refs.length)return null;
  const references=refs.flatMap(r=>validReceiptBillReference(r.body)?[r.body]:[]);
  const bills=references.length?await db.clubSupplierBill.findMany({where:{tenantId:t,id:{in:references.map(r=>r.billId)}},select:{id:true,partyId:true,currency:true,number:true,status:true,approvedBy:true,createdBy:true,approvedAt:true}}):[];
  const documentary=physical.map(r=>{
    const ref=references.find(x=>receiptBillKey(x)===receiptBillKey(r));
    const bill=ref?bills.find(b=>b.id===ref.billId):null;
    const valid=Boolean(ref&&bill&&approvedBill(bill)&&bill.partyId===row.supplierId&&bill.currency===row.currency&&bill.approvedAt.toISOString()===ref.approvedAt);
    const href="/vereinsleitung/material?"+new URLSearchParams({sicht:"teambedarf",belege:"1",belegCart:r.cartId,belegArtikel:r.article,belegZugang:String(r.stockRevision)});
    return {...r,href,bill:valid?{number:bill!.number,status:bill!.status}:null,invalidReference:Boolean(ref&&!valid)};
  });
  return {id:row.id,revision:state.revision,externalReference:row.externalOrderReference,currency:row.currency,amountMinor:row.amountMinor,commitmentId:row.commitmentId,articles:state.order.articles,receipts,documentary,deliveryReferences:state.order.deliveryReferences,complete:state.complete};
}
async function orderForEvidence(db:Prisma.TransactionClient,t:string,user:string,id:string,revision:number,lock:boolean){
  const ctx=await orderAuthority(db,t,user);
  if(!ctx||!canViewFinanceCommitments(ctx)||!canManageFinanceCommitments(ctx))return null;
  if(lock){
    const locked=await db.$queryRaw<{id:string}[]>`SELECT id FROM "MaterialSupplierOrder" WHERE "tenantId"=${t} AND id=${id} FOR UPDATE`;
    if(locked.length!==1)return null;
  }
  const row=await db.materialSupplierOrder.findFirst({where:{tenantId:t,id},select:{id:true,commitmentId:true,supplierId:true,obligationKey:true,currency:true,externalOrderReference:true,amountMinor:true,body:true}});
  if(!row)return null;
  const state=await readOrderState(db,t,row);
  if(!state||state.complete||state.revision!==revision)return null;
  return {row,state};
}
type ReceiptSelection=Pick<CanonicalCartReceipt,"cartId"|"article"|"stockRevision">;
export async function recordSupplierDelivery(t:string,user:string,orderId:string,revision:number,reference:string,selections:ReceiptSelection[],confirmed:boolean){
  if(confirmed!==true||typeof orderId!=="string"||!orderIdPattern.test(orderId)||!Number.isSafeInteger(revision)||revision<0||typeof reference!=="string"||!Array.isArray(selections)||!selections.length||selections.length>100||selections.some(c=>!c||typeof c.cartId!=="string"||typeof c.article!=="string"||!orderIdPattern.test(c.cartId)||!orderIdPattern.test(c.article)||!Number.isSafeInteger(c.stockRevision)||c.stockRevision<1)||new Set(selections.map(receiptKey)).size!==selections.length||!await canManageExternalOrders(t,user))return evidenceFailure;
  try{return await prisma.$transaction(async tx=>{
    const current=await orderForEvidence(tx,t,user,orderId,revision,true);
    if(!current||current.state.order.receiptEvidence.length+selections.length>1000)return evidenceFailure;
    const choices=await canonicalReceiptChoices(tx,t,current.state);
    const lines:CanonicalCartReceipt[]=[];
    for(const selected of selections){
      const choice=choices.find(c=>receiptKey(c)===receiptKey(selected));
      if(!choice)return evidenceFailure;
      lines.push({cartId:choice.cartId,article:choice.article,stockRevision:choice.stockRevision,quantity:choice.quantity});
    }
    try{receiveSupplierOrder(current.state.order,current.state.allocations,reference,lines)}catch{return evidenceFailure;}
    const body={kind:"receipt",reference,lines};
    await tx.materialSupplierOrderEvent.create({data:{tenantId:t,orderId,revision:revision+1,kind:"receipt",reference,body:JSON.parse(JSON.stringify(body)),actor:user}});
    await tx.materialSupplierReceiptClaim.createMany({data:lines.map(l=>({...l,tenantId:t,orderId,eventRevision:revision+1}))});
    return {ok:true as const};
  },{isolationLevel:"Serializable"})}catch(error){if(concurrentOperation(error))return evidenceFailure;throw error;}
}
