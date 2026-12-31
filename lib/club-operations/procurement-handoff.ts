/** Read-only work queue classification; never confers purchasing, reservation or issuing authority. */
export const handoffStates=["stock","shortage","planning","receipt","review","done"] as const;
export type HandoffState=typeof handoffStates[number];
export type HandoffFilter=HandoffState|"all";
type Scope={current:boolean;custodian:unknown};
type Line={remaining:number;maximum:number;eligible:boolean;consumable:boolean;canRoute:boolean;missing:number;reviewedShortage:number;reviewedStockRevision:number;receiptPlanQuantity:number};
export const handoffLabel:Record<HandoffFilter,string>={all:"Alle Positionen",stock:"Lagerausgabe",shortage:"Fehlmenge prüfen",planning:"Geprüfte Fehlmenge",receipt:"Wareneingang prüfen",review:"Klärung nötig",done:"Ausgegeben"};
export const handoffHint:Record<HandoffState,string>={stock:"Verfügbare Menge ausgeben; Lagerbestand wird beim Buchen erneut geprüft.",shortage:"Aktuellen Fehlbedarf zur unverbindlichen Lieferantenplanung prüfen.",planning:"Geprüfte Fehlmenge ohne bestätigten Zugang. Kein Auftrag oder Budgetversprechen.",receipt:"Physische Zugänge zur Bedarfsposition prüfen. Keine automatische Lagerausgabe.",review:"Team-Saison, Zuständigkeit, Artikel oder Bestellregel prüfen.",done:"Beantragte Menge ist innerhalb dieses noch offenen Warenkorbs ausgegeben."};
export function procurementHandoff(scope:Scope,line:Line):HandoffState{
  if(line.remaining===0)return "done";
  if(!scope.current||!scope.custodian||!line.eligible||line.consumable)return "review";
  if(line.maximum>0)return "stock";
  if(line.reviewedShortage>0&&line.reviewedStockRevision>0&&line.receiptPlanQuantity>0)return "receipt";
  if(!line.canRoute||line.missing<=0)return "review";
  if(line.reviewedShortage!==line.missing||!line.reviewedStockRevision)return "shortage";
  return "planning";
}
export function parseHandoffFilter(v:string):HandoffFilter{return handoffStates.includes(v as HandoffState)?v as HandoffState:"all";}
export function summarizeHandoffs<T extends Scope & {lines:Line[]}>(rows:readonly T[]){
  const counts:Record<HandoffFilter,number>={all:0,stock:0,shortage:0,planning:0,receipt:0,review:0,done:0};
  for(const row of rows)for(const line of row.lines){counts.all++;counts[procurementHandoff(row,line)]++;}
  return counts;
}

/** Filter only already authorized presentation fields; no additional query or identity discovery. */
export function searchHandoffRows<T extends {team:string;season:string;lines:{title:string}[]}>(rows:readonly T[],input:string):T[]{
  const term=input.trim().slice(0,100).toLocaleLowerCase("de-CH");
  if(!term)return [...rows];
  return rows.map(row=>({...row,lines:row.lines.filter(line=>[row.team,row.season,line.title].some(label=>label.toLocaleLowerCase("de-CH").includes(term)))})).filter(row=>row.lines.length>0);
}

export const receiptHandoffStates=["unlinked","verified","review"] as const;
export type ReceiptHandoffState=typeof receiptHandoffStates[number];
export type ReceiptHandoffFilter=ReceiptHandoffState|"all";
export const receiptHandoffLabel:Record<ReceiptHandoffFilter,string>={all:"Alle Zuordnungen",unlinked:"Rechnungsreferenz fehlt",verified:"Rechnung verknüpft",review:"Rechnungsreferenz prüfen"};
type ReceiptRow={team:string;season:string;title:string;reference:{valid:boolean;number?:string|null;supplier?:string|null}|null};
export function receiptHandoff(row:ReceiptRow):ReceiptHandoffState{return !row.reference?"unlinked":row.reference.valid?"verified":"review";}
export function parseReceiptHandoffFilter(v:string):ReceiptHandoffFilter{return receiptHandoffStates.includes(v as ReceiptHandoffState)?v as ReceiptHandoffState:"all";}
export function receiptHandoffQueue<T extends ReceiptRow>(rows:readonly T[],search:string,filter:ReceiptHandoffFilter){
 const term=search.trim().slice(0,100).toLocaleLowerCase("de-CH");
 const searched=rows.filter(row=>!term||[row.team,row.season,row.title,row.reference?.number,row.reference?.supplier].some(label=>label?.toLocaleLowerCase("de-CH").includes(term)));
 const counts:Record<ReceiptHandoffFilter,number>={all:searched.length,unlinked:0,verified:0,review:0};
 for(const row of searched)counts[receiptHandoff(row)]++;
 return {counts,rows:searched.filter(row=>filter==="all"||receiptHandoff(row)===filter)};
}

export const HANDOFF_PAGE_SIZE=25;
export function parseHandoffPage(raw:string){return /^\d{1,5}$/.test(raw)?Math.max(1,Number(raw)):1;}
export function pageHandoffRows<T extends {lines:unknown[]}>(rows:readonly T[],requested:number){
 const total=rows.reduce((n,r)=>n+r.lines.length,0),pages=Math.max(1,Math.ceil(total/HANDOFF_PAGE_SIZE));
 const page=Math.min(pages,Math.max(1,Number.isSafeInteger(requested)?requested:1));
 const start=(page-1)*HANDOFF_PAGE_SIZE,end=start+HANDOFF_PAGE_SIZE;
 let position=0;
 const visible:T[]=[];
 for(const row of rows){
  const from=Math.max(0,start-position),through=Math.min(row.lines.length,end-position);
  if(through>from)visible.push({...row,lines:row.lines.slice(from,through)});
  position+=row.lines.length;
  if(position>=end)break;
 }
 return {page,pages,total,rows:visible};
}
export function pageReceiptRows<T>(rows:readonly T[],requested:number){
 const total=rows.length,pages=Math.max(1,Math.ceil(total/HANDOFF_PAGE_SIZE)),page=Math.min(pages,Math.max(1,Number.isSafeInteger(requested)?requested:1));
 return {page,pages,total,rows:rows.slice((page-1)*HANDOFF_PAGE_SIZE,page*HANDOFF_PAGE_SIZE)};
}
