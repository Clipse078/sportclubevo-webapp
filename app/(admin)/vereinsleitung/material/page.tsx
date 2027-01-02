import IntentLink from "@/components/sce/navigation/IntentLink";
import { reviewerLabels } from "@/lib/reviewer-labels";
import { inventoryNotices as notices } from "@/lib/club-operations/operation-feedback";
import { OperationForm } from "@/lib/club-operations/OperationForm";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { prisma } from "@/lib/db/prisma";
import { inventoryContext,operationTime } from "@/lib/club-operations/access";
import {currentOperationAuthority} from "@/lib/club-operations/mutation-authority";
import { findHolders, saveInventory, stockHistory, resolveStockScan } from "@/lib/club-operations/inventory-actions";
import { available, physicalAvailable, reserved } from "@/lib/club-operations/workflows";
import { StockHistory, StockList, StockMovement, Stocktake } from "@/lib/club-operations/StockControls";
import { shiftDay, stockFilter, returnWindow, byBorrower, loans, type Inventory } from "@/lib/club-operations/inventory";
import { PersonPicker } from "@/lib/club-operations/PersonPicker";
import { InventoryViewNav, TeamInventoryOverview } from "@/lib/club-operations/TeamInventoryOverview";
import { MaterialOrderQueue } from "@/lib/club-operations/MaterialOrderQueue";
import { readMaterialQueue } from "@/lib/club-operations/material-order-queue-reader";
import { InventoryReport } from "@/lib/club-operations/InventoryReport";
import { parseReportFilter } from "@/lib/club-operations/inventory-report";
import { readInventoryReport } from "@/lib/club-operations/inventory-report-reader";
import { downloadInventoryReport, downloadTeamInventoryReport } from "@/lib/club-operations/inventory-report-actions";
import { readCockpitTeamInventory, readTeamInventory } from "@/lib/club-operations/team-inventory-reader";
import { readStockCatalog } from "@/lib/club-operations/stock-catalog-reader";
import { parseCatalogFilter } from "@/lib/club-operations/stock-catalog";
import {readArticlePhotoViews} from "@/lib/club-operations/article-photo-reader";
import {searchArticlePhotos,saveArticlePhoto} from "@/lib/club-operations/article-photo-actions";
import {ArticlePhotoPanel} from "@/lib/club-operations/ArticlePhoto";
import { StockCatalog } from "@/lib/club-operations/StockCatalog";
import { materialCameraEvaluation } from "@/lib/security/headers";
import { StockScanner,StockQrLabel } from "@/lib/club-operations/StockScanner";
import {loadCartReceiptEvidence,saveCartReceiptEvidence} from "@/lib/club-operations/cart-receipt-actions";
import {readTeamOrderReview} from "@/lib/club-operations/team-order-review";
import {handoffStates,handoffLabel,handoffHint,parseHandoffFilter,procurementHandoff,summarizeHandoffs,searchHandoffRows,pageHandoffRows,parseHandoffPage} from "@/lib/club-operations/procurement-handoff";
import {fulfilTeamOrderLine,confirmTeamOrderShortage} from "@/lib/club-operations/team-order-fulfilment-actions";
import {canMatchReceiptBill} from "@/lib/club-operations/receipt-bill-actions";
import {ReceiptBillRegister} from "@/lib/club-operations/ReceiptBillRegister";
import {canReviewReceiptBillVariance} from "@/lib/club-operations/receipt-bill-variance-reader";
import {ReceiptBillVariance} from "@/lib/club-operations/ReceiptBillVariance";
import { SupplierOrderRegister } from "@/lib/club-operations/SupplierOrderRegister";
import { SupplierDraftWorkspace } from "@/lib/club-operations/SupplierDraftWorkspace";
import { canPreviewSupplierDraft,loadSupplierDraft,previewSupplierDraft,loadReviewedSupplierDraft,previewReviewedSupplierDraft,previewSupplierQuotePolicy,canManageExternalOrders,loadOrderCommitments,loadExternalOrderRegister,captureExternalSupplierOrder,recordSupplierDelivery } from "@/lib/club-operations/supplier-draft-actions";
import {OrderRuleFields} from "@/lib/club-operations/OrderRuleFields";
import {saveOrderRule} from "@/lib/club-operations/order-rule-actions";
import {orderRule} from "@/lib/club-operations/order-rule";
import { TrackingModeFields } from "@/lib/club-operations/TrackingModeFields";
import { trackingLabels } from "@/lib/club-operations/inventory-tracking";
import { TeamKitTargets } from "@/lib/club-operations/TeamKitTargets";
import { readTeamKit,saveTeamKit } from "@/lib/club-operations/team-kit-actions";
import { activeCustodySeasons } from "@/lib/club-operations/season-custody";
import { StockBatch } from "@/lib/club-operations/StockBatch";
import { findBatchHolders, readStockBatch, saveStockBatch, readTeamStockBatch, saveTeamStockBatch, readTeamSeasonStockBatch, saveTeamSeasonStockBatch } from "@/lib/club-operations/inventory-batch-actions";

export const dynamic = "force-dynamic";
type Row={id:string;revision:number;body:Inventory};
const path="/vereinsleitung/material";
const input="block w-full min-h-11 mt-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
const primary="fca-button-primary min-h-11";
const panel="min-w-0 space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5";
const grid="grid gap-4 sm:grid-cols-2";

export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const [ctx,params]=await Promise.all([inventoryContext(),searchParams]);
  const {t,user,today}=ctx;
  const pick=(name:string)=>typeof params[name]==="string"?String(params[name]):"";
  const id=pick("item"),creating=pick("new")==="1"&&!id,notice=pick("notice");
  const teamView=pick("sicht")==="teams";
  if(pick("batch")==="1"&&!id&&!creating){
    if(!ctx.people&&!ctx.teams)notFound();
    // Resolve live rights before loading any recipient labels.
    if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
    const requestedTeam=pick("team"), sourceSeason=pick("saison");
    if(sourceSeason&&(!requestedTeam||! /^[\w-]{1,110}$/.test(sourceSeason)))notFound();
    if(requestedTeam&&(!ctx.teams||!/^[\w-]{1,110}$/.test(requestedTeam)))notFound();
    const teams=ctx.teams?await prisma.team.findMany({where:{tenantId:t,...(requestedTeam?{id:requestedTeam}:{})},select:{id:true,name:true,isActive:true},orderBy:{name:"asc"}}):[];
    const names=reviewerLabels(teams,"Team");
    if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
    const initialTeam=teams.some(team=>team.id===requestedTeam)?requestedTeam:undefined;
    if(requestedTeam&&!initialTeam)notFound();
    const source=sourceSeason?await prisma.teamSeason.findFirst({where:{id:sourceSeason,teamId:initialTeam,team:{tenantId:t}},select:{season:{select:{name:true}}}}):null;
    if(sourceSeason&&!source)notFound();
    // The locked-team overview never needs other teams or their custody labels.
    // Booking candidates still come from the separately authorised batch action.
    const overview=initialTeam?await readCockpitTeamInventory(ctx,initialTeam):null;
    if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
    const booking=<StockBatch key={JSON.stringify([t,user,initialTeam,pick("modus"),sourceSeason])} teams={teams.map((team,i)=>({...team,name:names[i].name}))} people={initialTeam?false:ctx.people} custodyPeople={ctx.people} today={today} initialTeam={initialTeam} lockedTeam={Boolean(initialTeam)} sourceSeasonName={source?source.season.name||"Ausgewählte Saison":undefined} initialMode={pick("modus")==="ruecknahme"||Boolean(initialTeam&&!teams[0]?.isActive)?"return":pick("modus")==="uebergabe"&&ctx.people?"handover":sourceSeason?"return":"issue"}
      load={initialTeam&&sourceSeason?readTeamSeasonStockBatch.bind(null,t,user,initialTeam,sourceSeason):initialTeam?readTeamStockBatch.bind(null,t,user,initialTeam):readStockBatch.bind(null,t,user)} lookup={findBatchHolders.bind(null,t,user)} save={initialTeam&&sourceSeason?saveTeamSeasonStockBatch.bind(null,t,user,initialTeam,sourceSeason):initialTeam?saveTeamStockBatch.bind(null,t,user,initialTeam):saveStockBatch.bind(null,t,user)}/>;
    const back=initialTeam?path+"?"+new URLSearchParams({sicht:"teams",team:initialTeam,...(sourceSeason?{saison:sourceSeason}:{})}):path+"?sicht=katalog";
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense"
      header={{title:"Material & Inventar",primaryAction:<a className={button} href={back}>Zur Übersicht</a>}}>
      <div id="inventory" className="min-w-0 space-y-4 text-sm">
        {Object.hasOwn(notices,notice)&&<div role="alert" className="rounded-xl p-3" data-sce-status-tone="waiting">{notices[notice as keyof typeof notices]}</div>}
        {overview&&initialTeam?<><InventoryViewNav teams showOrders={ctx.teams&&ctx.people} showTeamDemand={ctx.teams}/><div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" data-testid="team-custody-workspace">
          <div id="booking" className="min-w-0 scroll-mt-24 lg:col-start-2 lg:row-start-1">{booking}</div>
          <div className="min-w-0 lg:col-start-1 lg:row-start-1"><TeamInventoryOverview result={overview} selected={initialTeam} season={sourceSeason} today={today} verifiedSeason={source?{id:sourceSeason,name:source.season.name}:undefined} bookingOpen/></div>
        </div></>:booking}
      </div>
    </SceWorkspaceChrome>;
  }
  if(pick("sicht")==="teambedarf"&&!id&&!creating&&pick("batch")!=="1"){
    if(pick("belege")==="1"){
      if(!await canMatchReceiptBill(t,user))notFound();
      const cartId=pick("belegCart"),articleId=pick("belegArtikel"),revision=pick("belegZugang");
      const selected=cartId||articleId||revision?{cartId,articleId,stockRevision:Number(revision)}:null;
      if(pick("vergleich")==="1"){
        if(!selected||!await canReviewReceiptBillVariance(t,user))notFound();
        const href=path+"?"+new URLSearchParams({sicht:"teambedarf",belege:"1",belegCart:cartId,belegArtikel:articleId,belegZugang:revision});
        return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense" header={{title:"Rechnung und Finanzverpflichtung vergleichen",primaryAction:<a className={button} href={href}>Zum Rechnungsbeleg</a>}}>
          <ReceiptBillVariance tenant={t} user={user} receipt={selected} search={pick("vergleichSuche").trim()} commitmentId={pick("verpflichtung")||null}/>
        </SceWorkspaceChrome>;
      }
      return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense" header={{title:"Wareneingang und Rechnungsbelege",primaryAction:<a className={button} href={path+"?sicht=teambedarf"}>Zum Teambedarf</a>}}>
        <ReceiptBillRegister tenant={t} user={user} selected={selected} search={pick("belegSuche").trim()} notice={pick("belegNotice")} queueFilter={pick("belegSchritt")} queueSearch={pick("belegListeSuche")} queuePage={pick("belegSeite")}/>
      </SceWorkspaceChrome>;
    }
    const receiptCart=pick("eingang"),receiptArticle=pick("artikel");
    if(receiptCart){
      const evidence=await loadCartReceiptEvidence(ctx.t,ctx.user,receiptCart,receiptArticle);
      const notice=pick("receiptNotice");
      return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense" header={{title:"Wareneingang zuordnen",primaryAction:<a className={button} href={path+"?sicht=teambedarf"}>Zum Teambedarf</a>}}><div className="space-y-4">
        <p className="text-sm">Bereits gebuchte physische Zugänge einem geprüften Teambedarf zuordnen. Keine neue Bestandsbuchung, Reservierung oder Finanzfreigabe.</p>
        {notice==="linked"?<p role="status">Wareneingang zugeordnet.</p>:["stale","invalid"].includes(notice)?<p role="alert">Zuordnung nicht gespeichert. Bitte neu laden.</p>:null}
        {evidence?<section className={panel}><h2 className="font-semibold">{evidence.title}</h2><p>{evidence.planned} geprüfter Bedarf · {evidence.linked} Wareneingang zugeordnet · {Math.max(0,(evidence.planned??0)-evidence.linked)} ohne Zuordnung</p>
          {!evidence.choices.length?<p>Keine weiteren passenden unzugeordneten Zugänge.</p>:evidence.choices.map(receipt=><article key={receipt.stockRevision} className="space-y-2 border-t border-[var(--border)] pt-3"><h3 className="font-medium">Zugang · {operationTime(ctx.zone).format(new Date(receipt.changed))}</h3><p>{receipt.received} gebucht · {receipt.allocated} bereits zugeordnet · maximal {receipt.maximum} für diesen Bedarf</p><OperationForm action={saveCartReceiptEvidence.bind(null,ctx.t,ctx.user,receiptCart,receiptArticle,evidence.revision,receipt.stockRevision)} className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1">Zuordnungsmenge<input className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" type="number" name="quantity" min={1} max={receipt.maximum} defaultValue={receipt.maximum} required/></label><button className={primary}>Wareneingang zuordnen</button></OperationForm></article>)}
          <a className={button} href={path+"?sicht=teambedarf"}>Zur Lagerausgabe</a>
        </section>:<p role="alert">Keine aktuelle geprüfte Bedarfszuordnung verfügbar.</p>}
      </div></SceWorkspaceChrome>;
    }
    const rows=await readTeamOrderReview(ctx);
    const filter=parseHandoffFilter(pick("schritt"));
    const search=pick("bedarfSuche").trim().slice(0,100);
    const searched=rows===null?null:searchHandoffRows(rows,search);
    const counts=searched===null?null:summarizeHandoffs(searched);
    const filtered=searched?.map(row=>({...row,lines:row.lines.filter(line=>filter==="all"||procurementHandoff(row,line)===filter)})).filter(row=>row.lines.length>0)??[];
    const paged=pageHandoffRows(filtered,parseHandoffPage(pick("bedarfSeite")));
    const pageHref=(page:number)=>path+"?"+new URLSearchParams({sicht:"teambedarf",...(filter==="all"?{}:{schritt:filter}),...(search?{bedarfSuche:search}:{}),bedarfSeite:String(page)});
    const canSupplier=await canPreviewSupplierDraft(t,user);
    const canBills=await canMatchReceiptBill(t,user);
    const notice=pick("cartNotice");
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense" header={{title:"Team-Materialbedarf",primaryAction:<a className={button} href={path}>Zum Bestand</a>}}><div className="space-y-4">
      <InventoryViewNav teams={false} showTeams={ctx.teams} showTeamDemand teamDemand showOrders={ctx.teams&&ctx.people} showSupplierDraft={canSupplier}/>
      <div className="flex flex-wrap gap-2">
        {canSupplier&&<a className={button} href={path+"?sicht=lieferanten&quelle=geprueft"}>Geprüfte Team-Fehlmengen planen</a>}
        {canBills&&<a className={button} href={path+"?sicht=teambedarf&belege=1"}>Wareneingang und Rechnungsbelege</a>}
      </div>
      {counts&&<form method="get" action={path} className="flex flex-wrap gap-2 items-end"><input type="hidden" name="sicht" value="teambedarf"/>{filter!=="all"&&<input type="hidden" name="schritt" value={filter}/>}<label className="flex-1 min-w-0 text-sm">Team, Saison oder Artikel suchen<input name="bedarfSuche" maxLength={100} defaultValue={search} className="mt-1 block w-full min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"/></label><button className={button} type="submit">Suchen</button>{search&&<a className={button} href={path+"?sicht=teambedarf"+(filter==="all"?"":"&schritt="+filter)}>Suche löschen</a>}</form>}
      {counts&&<nav aria-label="Nächster Arbeitsschritt" className="flex flex-wrap gap-2 min-w-0">{(["all",...handoffStates] as const).map(v=><a key={v} className={v===filter?primary:button} aria-current={v===filter?"page":undefined} href={path+"?"+new URLSearchParams({sicht:"teambedarf",...(v==="all"?{}:{schritt:v}),...(search?{bedarfSuche:search}:{})})}>{handoffLabel[v]} <span className="tabular-nums">({counts[v]})</span></a>)}</nav>}
      <p className="text-sm">Lager zuerst: verfügbare Artikel direkt ausgeben. Freie Mengen sind Momentaufnahmen, keine Reservierung oder Budgetfreigabe.</p>
      {notice==="issued"?<p role="status">Lagerausgabe gespeichert.</p>:notice==="shortage"?<p role="status">Fehlmenge für die Lieferantenplanung geprüft.</p>:["stale","invalid"].includes(notice)?<p role="alert">Ausgabe nicht gespeichert. Bitte prüfen und neu laden.</p>:null}
      {rows===null?<p role="alert">Bedarf nicht verfügbar.</p>:rows.length===0?<p className={panel}>Kein offener Teambedarf.</p>:filtered.length===0?<p className={panel}>{search?"Keine Positionen für diese Suche.":"Keine Positionen für diesen Arbeitsschritt."}</p>:paged.rows.map(row=><article className={panel+" space-y-3"} key={row.id}>
        <div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">{row.team} · {row.season}</h2><span data-sce-status-tone={row.current?"waiting":"danger"}>{row.current?"Zur Materialprüfung":"Saison prüfen"}</span></div>
        {row.custodian?<p className="text-sm">Verantwortlich: {row.custodian.name}</p>:<p className="text-sm">Keine bestätigte Ausgabe-Zuständigkeit.</p>}
        {row.lines.map(line=><section key={line.id} aria-label={line.title} className="space-y-2 border-t border-[var(--border)] pt-3 min-w-0"><div className="flex flex-wrap justify-between gap-2"><strong>{line.title}</strong><span>{line.quantity} beantragt · {line.issued} ausgegeben · {line.remaining} offen</span></div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm"><strong>Nächster Schritt: {handoffLabel[procurementHandoff(row,line)]}</strong><span>{handoffHint[procurementHandoff(row,line)]}</span></div>
          {line.remaining>0&&<p className="text-sm">{!line.eligible?"Artikel oder Kit-Ziel prüfen":line.consumable?"Verbrauchsmaterial separat prüfen":`Lager frei ${line.free} · ${line.missing} Bedarf ausser Lager`}</p>}
          {line.reviewedShortage>0&&<p className="text-sm">Geprüfte Planungsmenge: {line.reviewedShortage} · {line.receiptPlanQuantity} Wareneingang zugeordnet · keine Budgetfreigabe</p>}
          {line.receiptQuantity>0&&<p className="text-sm">{line.receiptQuantity} physische Zugänge insgesamt zugeordnet (keine Reservierung)</p>}
          {row.current&&row.custodian&&line.reviewedShortage>0&&line.reviewedStockRevision>0&&<a className={button} href={path+"?"+new URLSearchParams({sicht:"teambedarf",eingang:row.id,artikel:line.id})}>Wareneingang zuordnen</a>}
          {row.current&&row.custodian&&line.canRoute&&line.maximum===0&&line.missing>0&&(line.reviewedShortage!==line.missing||!line.reviewedStockRevision)&&<OperationForm action={confirmTeamOrderShortage.bind(null,ctx.t,ctx.user,row.id,row.revision,line.id,line.revision,row.custodian.id)}><button className={button}>Fehlmenge für Planung prüfen</button></OperationForm>}
          {row.current&&row.custodian&&line.maximum>0&&<OperationForm action={fulfilTeamOrderLine.bind(null,ctx.t,ctx.user,row.id,row.revision,line.id,line.revision,row.custodian.id)} className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1">Ausgabemenge<input className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" name="quantity" type="number" min={1} max={line.maximum} defaultValue={line.maximum} required/></label>
            <label className="min-w-0 flex-1">Rückgabedatum<input className="block min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3" name="due" type="date" min={ctx.today} required/></label>
            <button className={primary}>Aus Lager buchen</button>
          </OperationForm>}
        </section>)}</article>)}
      {paged.pages>1&&<nav aria-label="Teambedarf Seiten" className="flex flex-wrap items-center justify-between gap-2">{paged.page>1?<a className={button} href={pageHref(paged.page-1)}>Zurück</a>:null}<span className="text-sm">Seite {paged.page} von {paged.pages} · {paged.total} Positionen</span>{paged.page<paged.pages?<a className={button} href={pageHref(paged.page+1)}>Weiter</a>:null}</nav>}
      </div></SceWorkspaceChrome>;
  }
  if(pick("sicht")==="lieferanten"&&!id&&!creating&&pick("batch")!=="1"){
    if(!await canPreviewSupplierDraft(t,user))notFound();
    const reviewed=pick("quelle")==="geprueft";
    const pageParam=pick("bestellseite");
    const orderPage=/^[1-9]\d{0,7}$/.test(pageParam)?Number(pageParam):1;
    // These two read paths have independent fresh authority checks; overlap them
    // without broadening the projection, preloading other pages or caching access.
    const [source,orderScope]=await Promise.all([
      reviewed?loadReviewedSupplierDraft(t,user):loadSupplierDraft(t,user),
      (async()=>{
        const mayManageOrders=reviewed&&await canManageExternalOrders(t,user);
        const orderRegister=mayManageOrders?await loadExternalOrderRegister(t,user,orderPage):null;
        return {mayManageOrders,orderRegister};
      })(),
    ]);
    const {mayManageOrders,orderRegister}=orderScope;
    const registerHref=(n:number)=>path+"?sicht=lieferanten&quelle=geprueft&bestellseite="+n+"#bestellregister";
    if(!await canPreviewSupplierDraft(t,user))notFound();
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense" header={{title:"Lieferantenentwürfe",primaryAction:<a className={button} href={path}>Zum Bestand</a>}}>
      <div className="space-y-4"><InventoryViewNav teams={false} showTeams={ctx.teams} showOrders={ctx.teams&&ctx.people} supplierDraft showSupplierDraft showTeamDemand={ctx.teams}/>
        <nav aria-label="Bedarfsquelle" className="flex flex-wrap gap-2"><a className={reviewed?button:primary} aria-current={!reviewed?"page":undefined} href={path+"?sicht=lieferanten"}>Kit-Planung</a><a className={reviewed?primary:button} aria-current={reviewed?"page":undefined} href={path+"?sicht=lieferanten&quelle=geprueft"}>Geprüfte Team-Fehlmengen</a></nav>
        {source?<SupplierDraftWorkspace key={reviewed?"reviewed":"kit"} reviewed={reviewed} lines={source.lines} suppliers={source.suppliers} preview={(reviewed?previewReviewedSupplierDraft:previewSupplierDraft).bind(null,t,user)} quotePreview={previewSupplierQuotePolicy.bind(null,t,user,reviewed)} orderRegister={orderRegister} loadCommitments={mayManageOrders?loadOrderCommitments.bind(null,t,user):undefined} captureOrder={mayManageOrders?captureExternalSupplierOrder.bind(null,t,user):undefined}/>:<p role="alert">Bedarf nicht verfügbar. Es werden keine unvollständigen Zahlen angezeigt.</p>}
        {orderRegister?<div id="bestellregister" className="space-y-3">
          {orderRegister.orders.length?<SupplierOrderRegister orders={orderRegister.orders} record={recordSupplierDelivery.bind(null,t,user)}/>:<p role="status">{orderPage===1?"Noch keine externe Bestellung intern zugeordnet.":"Keine Bestellungen auf dieser Seite."}</p>}
          {(orderPage>1||orderRegister.hasNext)&&<nav aria-label="Bestellseiten" className="flex flex-wrap items-center gap-3">
            {orderPage>1&&<IntentLink prefetch={false} className={button} href={registerHref(orderRegister.orders.length?orderPage-1:1)}>{orderRegister.orders.length?"Zurück":"Zur ersten Seite"}</IntentLink>}
            <span aria-current="page">Seite {orderPage}</span>
            {orderRegister.hasNext&&<IntentLink prefetch={false} className={button} href={registerHref(orderPage+1)}>Weiter</IntentLink>}
          </nav>}
        </div>:mayManageOrders?<p role="alert">Bestellregister nicht vollständig verfügbar. Keine neue Zuordnung möglich.</p>:null}
      </div>
    </SceWorkspaceChrome>;
  }
  if(pick("sicht")==="bestellungen"&&!id&&!creating){
    if(!ctx.teams||!ctx.people)notFound();
    const result=await readMaterialQueue(ctx);
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1440px] min-w-0" density="dense"
      header={{title:"Bestellungen",description:"Team-Anfragen, Lagerverfügbarkeit und Beschaffungsprüfung"}}>
      <div className="min-w-0 space-y-4 text-sm" id="inventory">
        <InventoryViewNav teams={false} orders showOrders showTeams showTeamDemand showSupplierDraft={await canPreviewSupplierDraft(t,user)}/>
        <MaterialOrderQueue result={result} params={params} zone={ctx.zone}/>
      </div>
    </SceWorkspaceChrome>;
  }
  if(pick("sicht")==="katalog"&&!id&&!creating&&pick("batch")!=="1"){
    const filter=parseCatalogFilter(params);
    const view=await readStockCatalog(ctx,filter);
    const photoViews=view.ok?await readArticlePhotoViews(ctx,view.items.map(i=>i.id)):{photos:{}};
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense"
      header={{title:"Material & Inventar",primaryAction:<a className={primary} href={path+"?new=1"}>+ Artikel erfassen</a>}}>
      <div id="inventory" className="min-w-0 space-y-3 text-sm">
        <InventoryViewNav teams={false} catalog showTeams={ctx.teams} showOrders={ctx.teams&&ctx.people} showTeamDemand={ctx.teams}/>
        {(ctx.people||ctx.teams)&&<a className={button} href={path+"?batch=1"}>Sammelbuchung</a>}
        <StockScanner lookup={resolveStockScan.bind(null,t,user)} cameraEnabled={materialCameraEvaluation(process.env)}/>
        <StockCatalog view={view} filter={filter} canIssue={ctx.people||ctx.teams} photos={photoViews.photos}/>
      </div>
    </SceWorkspaceChrome>;
  }
  if(pick("sicht")==="bericht"&&!id&&!creating&&pick("batch")!=="1"){
    const filter=parseReportFilter(params.status,params.q);
    const report=await readInventoryReport(ctx,filter);
    const page=pick("seite");
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense"
      header={{title:"Material & Inventar",primaryAction:<a className={primary} href={path+"?new=1"}>+ Artikel erfassen</a>}}>
      <div id="inventory" className="min-w-0 space-y-4 text-sm">
        <InventoryViewNav teams={false} report showTeams={ctx.teams} showOrders={ctx.teams&&ctx.people} showTeamDemand={ctx.teams}/>
        <InventoryReport report={report} filter={filter} page={/^\d{1,5}$/.test(page)?Number(page):1}
          load={downloadInventoryReport.bind(null,t,user,filter.status,filter.query)}/>
      </div>
    </SceWorkspaceChrome>;
  }
  if(teamView&&(!ctx.teams||(pick("team")&&!/^[\w-]{1,110}$/.test(pick("team")))))notFound();
  if(teamView&&!id&&!creating) {
    const team=pick("team"), query=pick("q").trim().slice(0,100), page=pick("seite"), season=team?pick("saison"):"";
    if(season&&!/^[\w-]{1,110}$/.test(season))notFound();
    const result=await readTeamInventory(ctx);
    const verified=season&&team&&season!=="unassigned"&&result.ok&&result.groups.some(group=>group.id===team)?await prisma.teamSeason.findFirst({where:{id:season,teamId:team,team:{tenantId:t}},select:{season:{select:{name:true}}}}):null;
    const eligible=result.ok&&result.groups.some(group=>group.id===team)&&team?await activeCustodySeasons(prisma,t,team):[];
    const activeSeason=eligible.some(s=>s.id===season);
    const kits=activeSeason?await readTeamKit(t,user,team,season):null;
    if(team&&!await currentOperationAuthority(prisma,t,user,{material:true,teams:true,people:ctx.people}))notFound();
    return <SceWorkspaceChrome className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0" density="dense"
      header={{title:"Material & Inventar",primaryAction:<a className={primary} href={path+"?new=1"}>+ Artikel erfassen</a>}}>
      <div id="inventory" className="min-w-0 space-y-4 text-sm">
        <InventoryViewNav teams showOrders={ctx.teams&&ctx.people} showTeamDemand={ctx.teams}/>{Object.hasOwn(notices,notice)&&<p role={notice==="batch"||notice==="kitSaved"?"status":"alert"} className="rounded-xl p-3" data-sce-status-tone={notice==="batch"||notice==="kitSaved"?"success":"waiting"}>{notices[notice as keyof typeof notices]}</p>}<TeamInventoryOverview result={result} selected={team} query={query} status={pick("status")} canHandover={ctx.people}
          page={/^\d{1,5}$/.test(page)?Number(page):1} season={season} today={ctx.today} verifiedSeason={verified?{id:season,name:verified.season.name}:undefined}
          eligibleSeasons={eligible} load={team?downloadTeamInventoryReport.bind(null,t,user,team,season):undefined}/>
        {activeSeason&&<TeamKitTargets key={team+":"+season} rows={kits} save={saveTeamKit.bind(null,t,user,team,season)}/>}
      </div>
    </SceWorkspaceChrome>;
  }
  const rows=creating?[]:await prisma.$queryRaw<Row[]>`
    SELECT id,revision,CASE WHEN ${id}='' THEN body - 'note' - 'movementNote' - 'detail' ELSE body END AS body FROM (
    SELECT DISTINCT ON (id) id,revision,body FROM "ClubOperation"
    WHERE tenant=${t} AND kind='stock' AND (${id}='' OR id=${id})
    ORDER BY id,revision DESC) latest`;
  const filter=stockFilter(pick("bestand"));
  const listHref=teamView?path+"?"+new URLSearchParams({sicht:"teams",...(pick("team")?{team:pick("team")}:{})}):path+(filter==="all"?"":"?bestand="+filter);
  const row=id?rows[0]:undefined;
  if(id && !row)notFound();
  const b=row?.body;
  const photoViews=row?await readArticlePhotoViews(ctx,[row.id],true):null;
  // Native suggestions stay editable. Only use active, current labels from
  // this club. Never transfer retired locations or article notes to the form.
  const choices=creating||b&&!b.archived?await prisma.$queryRaw<{category:string;location:string}[]>`
    SELECT DISTINCT coalesce(body->>'category','') AS category,coalesce(body->>'location','') AS location
    FROM (SELECT DISTINCT ON (id) body FROM "ClubOperation"
      WHERE tenant=${t} AND kind='stock' ORDER BY id,revision DESC) latest
    WHERE NOT (body @> '{"archived":true}'::jsonb)`:[];
  const suggestions=(key:"category"|"location")=><datalist id={"stock-"+key}>
    {Array.from(new Set(choices.map(row=>row[key]).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"de"))
      .map(value=><option key={value} value={value}/>)}
  </datalist>;
  const send=saveInventory.bind(null,t,user,row?.id??randomUUID(),row?.revision??0);
  const lookup=findHolders.bind(null,t,user);
  const teams=ctx.teams&&b?await prisma.team.findMany({
    where:{tenantId:t},select:{id:true,name:true,isActive:true},orderBy:{name:"asc"}
  }):[];
  const personIds=new Set<string>();
  for(const r of rows) {
    if(r.body.responsible)personIds.add(r.body.responsible.slice(7));
  }
  if(b)for(const key of Object.keys(b.stock.loans)){
    if(key?.startsWith("person:"))personIds.add(key.slice(7));
  }
  const people=ctx.people&&personIds.size?await prisma.person.findMany({where:{tenantId:t,id:{in:Array.from(personIds)}},select:{id:true,firstName:true,lastName:true,isActive:true}}):[];
  const names=new Map<string,string>();
  const holders=reviewerLabels(people.map(p=>({id:p.id,name:p.firstName+" "+p.lastName})),"Person");
  for(const p of holders)names.set("person:"+p.id,p.name);
  for(const team of reviewerLabels(teams,"Team"))names.set("team:"+team.id,team.name);
  const who=(key?:string)=>key?names.get(key)||"Nicht verfügbar":"Nicht zugewiesen";
  const active=new Set([...people.filter(p=>p.isActive).map(p=>"person:"+p.id),
    ...teams.filter(p=>p.isActive).map(p=>"team:"+p.id)]);
  const until=shiftDay(today,6);
  const low=(item:Inventory)=>available(item.stock)<=item.minimum;
  const items=b?[]:rows.map(({id,body:x})=>{
    const free=available(x.stock);
    return {id,title:[x.title,x.variant].filter(Boolean).join(" "),category:x.category,location:x.location,
      responsible:who(x.responsible),sample:Boolean(x.sample),trackingMode:x.trackingMode,serialNumber:x.serialNumber,free,total:x.stock.total,repair:x.stock.repair,
      ...returnWindow(x,today,until),low:free<=x.minimum,borrowed:x.stock.total-x.stock.repair-free-reserved(x.stock),reserved:reserved(x.stock),archive:x.archived};
  }).sort((a,b)=>(a.firstLate||a.firstSoon||"9999-12-31").localeCompare(b.firstLate||b.firstSoon||"9999-12-31")||a.title.localeCompare(b.title,"de"));
  const quantity=<label>Menge<input className={input} type="number" name="quantity" min={1} max={9999999} defaultValue={1} required/></label>;
  const hasScoped=(holder:string)=>Boolean(b&&loans(b).some(l=>l.holder===holder&&l.custody));
  const due=<label>Rückgabe bis<input className={input} type="date" name="due" min={today} required/></label>;
  const editor=<OperationForm action={send} className={grid}>
    <label>Artikel<input className={input} name="title" maxLength={100} required defaultValue={b?.title}/></label>
    <label>Variante / Grösse<input className={input} name="variant" maxLength={60} defaultValue={b?.variant}/></label>
    <label>Kategorie<input name="category" list="stock-category" className={input} maxLength={70} defaultValue={b?.category}/>{suggestions("category")}</label>
    <label>Standort<input name="location" list="stock-location" className={input} maxLength={100} defaultValue={b?.location}/>{suggestions("location")}</label>
    {!b&&<TrackingModeFields/>}
    <label>Barcode<input name="barcode" className={input} maxLength={64} defaultValue={b?.barcode} autoCapitalize="characters"/></label>
    <label>Mindestbestand<input name="minimum" type="number" min={0} required defaultValue={b?.minimum??0} className={input}/></label>
    {!b&&<label>Anfangsbestand<input name="total" type="number" min={0} required defaultValue={0} className={input}/></label>}
    {ctx.people&&<PersonPicker staff lookup={lookup}/>}
    <label className="sm:col-span-2">Notiz<textarea className={input} name="note" maxLength={1600} defaultValue={b?.note}/></label>
    <button className={primary+" justify-self-start"} name="action" value="edit">Speichern</button>
  </OperationForm>;
  if(!await currentOperationAuthority(prisma,t,user,{material:true,people:ctx.people,teams:ctx.teams}))notFound();
  return <SceWorkspaceChrome
    className="sce-premium-workspace mx-auto w-full max-w-[1200px] min-w-0"
    density="dense"
    header={{
      title: "Material & Inventar",
      primaryAction: b || creating
        ? <a className={button} href={listHref}>Zur Liste</a>
        : <a className={primary} href={path + "?new=1"}>+ Artikel erfassen</a>,
    }}
  >
    <div key={JSON.stringify([t,user,id,row?.revision])} id="inventory" className="min-w-0 scroll-mt-24 space-y-4 text-sm [overflow-wrap:anywhere]">
    {!b&&!creating&&<><InventoryViewNav teams={false} showTeams={ctx.teams} showOrders={ctx.teams&&ctx.people} showTeamDemand={ctx.teams} showSupplierDraft={ctx.teams&&await canPreviewSupplierDraft(t,user)}/><StockScanner lookup={resolveStockScan.bind(null,t,user)} cameraEnabled={materialCameraEvaluation(process.env)}/></>}
    {!b&&!creating&&(ctx.people||ctx.teams)&&<a className={button} href={path+"?batch=1"}>Sammelbuchung</a>}
    {Object.hasOwn(notices,notice)&&<div role={notice==="batch"||notice==="orderRuleSaved"?"status":"alert"} data-sce-status-tone={notice==="batch"||notice==="orderRuleSaved"?"success":"waiting"} className="rounded-xl p-3">{notices[notice as keyof typeof notices]}</div>}
    {creating?<section className={panel}><h2 className="text-lg font-semibold">Artikel erfassen</h2>{editor}</section>:b?
    <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="min-w-0 space-y-4">
        <section className={panel}>
          {(b.sample||b.category||b.location)&&<p>{[b.sample&&"Testartikel",b.category,b.location].filter(Boolean).join(" · ")}</p>}
          <h2 className="text-xl font-bold">{b.title} {b.variant}</h2>
          <p className="text-sm text-[var(--text-2)]">{trackingLabels[b.trackingMode??"quantity"]}{b.serialNumber?" · Seriennummer "+b.serialNumber:""}</p>
          {row&&!b.archived&&!b.sample&&<StockQrLabel id={row.id} barcode={b.barcode}/>}
          <div className="flex flex-wrap gap-4">
            <strong>{available(b.stock)} / {b.stock.total} verfügbar</strong><span>{reserved(b.stock)} reserviert</span><span>{b.stock.repair} in Reparatur</span>
            {low(b)&&<span data-sce-status-tone="waiting" className="inline-block rounded-full px-2 py-1 text-xs font-semibold">Nachbestellen · Minimum {b.minimum}</span>}
          </div>
          <p>Verantwortlich · {who(b.responsible)}</p><p className="whitespace-pre-wrap">{b.note}</p>
          {row&&photoViews?.enabled&&<>{pick("photoNotice")==="saved"?<p role="status">Bildzuordnung gespeichert.</p>:["invalid","stale"].includes(pick("photoNotice"))?<p role="alert">Bildzuordnung nicht gespeichert. Bitte neu laden.</p>:null}<ArticlePhotoPanel key={row.revision} photo={photoViews.photos[row.id]} hasRef={Boolean(b.photo)} editable={!b.archived&&!b.sample} search={searchArticlePhotos.bind(null,t,user)} save={saveArticlePhoto.bind(null,t,user,row.id,row.revision)}/></>}{!b.archived&&<details><summary className="cursor-pointer py-3 font-semibold">Artikel bearbeiten</summary>{editor}</details>}{!b.archived&&!b.sample&&b.trackingMode!=="serialized"&&ctx.teams&&row&&<section id="order-rule" className="border-t border-[var(--border)] pt-3 space-y-3"><h3 className="font-semibold">Trainerkatalog & Bestelllimit</h3><p className="text-sm">{b.orderRule?"Katalog veröffentlicht · Limit "+b.orderRule.limit:"Nicht allgemein veröffentlicht · bestehende Kit-Ziele bleiben sichtbar"}</p><OperationForm action={saveOrderRule.bind(null,t,user,row.id,row.revision)} className="space-y-3"><OrderRuleFields key={row.revision} rule={orderRule(b)}/><button className={primary}>Bestellregel speichern</button></OperationForm></section>}
        </section>
        {Object.keys(b.stock.loans).length>0&&<section id="ausleihen" tabIndex={-1} className={panel+" scroll-mt-24"}>
          <h3 className="font-semibold">Offene Ausleihen</h3>
          {byBorrower(b).map(({holder,quantity:n,dates})=><div key={holder} className="space-y-2 border-t pt-3">
            <strong>{who(holder)} · {n} Stück</strong>
            {dates.map(([date,units])=><div key={date} className="rounded-xl bg-[var(--surface-2)] px-3 py-2">
              <span className={date&&date<today?"font-semibold text-[color:var(--sce-danger)]":""}>
                {date&&date<today&&"Überfällig · "}{units} Stück · {date?date.split("-").reverse().join("."):"Ohne Frist"}
              </span>
              {names.has(holder)&&!active.has(holder)&&<p className="text-[color:var(--text-2)]">Inaktiv · nur Rücknahme und Ausbuchung möglich</p>}
              {active.has(holder)&&!hasScoped(holder)&&date!=="9999-12-31"&&<details><summary className="cursor-pointer py-3">Frist verlängern</summary>
                <OperationForm action={send} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="holder" value={holder}/>
                  <input type="hidden" name="quantity" value={units}/>
                  <input type="hidden" name="previousDue" value={date}/>
                  <label>Neue Frist<input className={input} type="date" name="due" min={date>=today?shiftDay(date,1):today} required/></label>
                  <button className={button} name="action" value="extend">Für {units} Stück verlängern</button>
                </OperationForm>
              </details>}
            </div>)}
            {ctx.teams&&holder.startsWith("team:")&&hasScoped(holder)?<a className={button} href={path+"?"+new URLSearchParams({batch:"1",team:holder.slice(5),modus:"ruecknahme"})}>Saisonbezogene Rücknahme / Übergabe</a>:names.has(holder)&&<StockMovement key={row?.revision} action={send} loan={{holder,quantity:n,dates}} free={available(b.stock)} repairs={b.stock.repair}/>}
          </div>)}
        </section>}
        {!b.archived&&<section id="bestand-aendern" tabIndex={-1} className={panel+" scroll-mt-24"}>
          <h3 className="font-semibold">Bestand verändern</h3>
          <StockMovement key={"move:"+row?.id+":"+row?.revision} action={send} free={available(b.stock)} repairs={b.stock.repair} trackingMode={b.trackingMode} total={b.stock.total}/>
          <Stocktake key={row?.id+":"+row?.revision} action={send} physical={physicalAvailable(b.stock)} lastCount={b.lastCount}/>
        </section>}
      </div>
      <div className="min-w-0 space-y-4">
        {!b.archived&&b.trackingMode!=="consumable"&&available(b.stock)>0&&(ctx.people||ctx.teams)&&<section id="ausgeben" tabIndex={-1} className={panel+" scroll-mt-24"}>
          <h3 className="text-base font-semibold">Material ausgeben</h3>
          {ctx.teams&&ctx.people&&<a className={button} href={path+"?batch=1"}>An Team ausgeben · Saison und Verantwortung</a>}
          {ctx.people&&<details open={!ctx.teams}><summary className="cursor-pointer py-3 font-semibold">An Person ausgeben</summary>
            <OperationForm action={send} className="space-y-3"><PersonPicker lookup={lookup}/><div className={grid}>{quantity}{due}</div>
              <button className={primary} name="action" value="issue">Ausgabe bestätigen</button></OperationForm>
          </details>}
        </section>}
        {row&&<StockHistory key={JSON.stringify([t,user,id,row.revision])} revision={row.revision}
          load={stockHistory.bind(null,t,user,id,row.revision)}/>}
        <OperationForm action={send}><button name="action" value={b.archived?"restore":"archive"} disabled={!b.archived&&reserved(b.stock)>0} className={button}>{b.archived?"Wiederherstellen":"Artikel archivieren"}</button></OperationForm>
      </div>
    </div>:<StockList key={t+":"+user+":"+filter} items={items} initialFilter={filter} canIssue={ctx.people||ctx.teams}/>}
    </div>
  </SceWorkspaceChrome>;
}
