import { available, move, physicalAvailable, type Stock } from "./workflows";
import {assertTracking,type TrackingMode} from "./inventory-tracking";

export type CustodyAllocation={id:string;teamSeasonId:string;personId:string};
export type InventoryLot={holder:string;quantity:number;due:string;custody?:CustodyAllocation};
const identifier=/^[\w-]{1,110}$/;
export function validCustody(c:unknown):c is CustodyAllocation {
  if(!c||typeof c!=="object")return false;
  const a=c as CustodyAllocation;
  return [a.id,a.teamSeasonId,a.personId].every(v=>typeof v==="string"&&identifier.test(v));
}
export type Inventory = {
  title: string; category: string; location: string; variant?: string; note: string;
  responsible?: string; barcode?:string; trackingMode?:TrackingMode; serialNumber?:string; kitTargets?:{teamSeasonId:string;minimum:number;target:number}[]; orderRule?:import("./order-rule").OrderRule; minimum: number; archived: boolean; stock: Stock;
  lots?: InventoryLot[];
  detail: string; photo?:import("./article-photo").ArticlePhotoRef; batchId?: string; lastCount?: string; movementNote?: string; sample?: boolean;
};
export const moves = {
  receive: "Zugang", issue: "Ausgabe", return: "Rückgabe", damage: "In Reparatur",
  repair: "Repariert", loss: "Verlust im Lager", missing: "Verlust bei Ausleihe",
  broken: "Defekt zurück", discard: "Reparatur ausgebucht", extend: "Frist verlängert", consume:"Verbrauch"
};
export function loans(item: Pick<Inventory, "stock" | "lots">) {
  const entries:InventoryLot[] = item.lots ?? Object.entries(item.stock.loans).map(([holder,quantity])=>({holder,quantity,due:""}));
  const totals = new Map<string,number>();
  const allocations=new Set<string>();
  for (const lot of entries) {
    if (!Number.isSafeInteger(lot.quantity) || lot.quantity < 1) throw Error("Ungültige Ausleihe");
    if(lot.custody){if(!lot.holder.startsWith("team:")||!validCustody(lot.custody)||allocations.has(lot.custody.id))throw Error("Ungültige Saisonzuordnung");allocations.add(lot.custody.id);}
    totals.set(lot.holder,(totals.get(lot.holder)??0)+lot.quantity);
  }
  if (totals.size !== Object.keys(item.stock.loans).length ||
      Array.from(totals).some(([key,qty])=>item.stock.loans[key]!==qty)) throw Error("Bestand prüfen");
  return entries;
}
export function requiresReason(action: keyof typeof moves) {
  return ["broken","damage","loss","missing","discard","consume"].includes(action);
}

export function onLoan(action: keyof typeof moves) {
  return ["return","broken","missing","extend"].includes(action);
}

export function book(item: Inventory, action: keyof typeof moves, quantity: number, holder: string, due: string,
  today: string, previousDue = "", note = "", returnDue = "", allocation = "", custody?:CustodyAllocation): Inventory {
  if (item.archived || !Object.hasOwn(moves,action) || !Number.isSafeInteger(quantity) || quantity < 1)
    throw Error("Keine Buchung möglich");
  if (note.length > 300 || note.includes("\0")) throw Error("Vermerk prüfen");
  const mode=assertTracking(item);
  if(mode==="consumable"&&!["receive","loss","consume"].includes(action))throw Error("Verbrauchsmaterial nicht ausleihbar");
  if(action==="consume"&&(mode!=="consumable"||!note.trim()||holder||due||returnDue||allocation||custody))throw Error("Verbrauch prüfen");
  if(mode==="serialized"&&quantity!==1)throw Error("Genau ein Serienartikel");
  if(returnDue&&(!["return","missing","broken"].includes(action)||
    (returnDue!=="undated"&&!/^\d{4}-\d{2}-\d{2}$/.test(returnDue))))throw Error("Rückgabeposten prüfen");
  if(custody&&(action!=="issue"||!holder.startsWith("team:")||!validCustody(custody)))throw Error("Saisonzuordnung prüfen");
  if(allocation&&(!identifier.test(allocation)||!(["return","missing","broken"] as string[]).includes(action)))throw Error("Ausleihe prüfen");
  const next = structuredClone(item);
  delete next.batchId;
  const lots = loans(next);
  if (action === "issue" || action === "extend") {
    const d = new Date(due+"T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(+d) || d.toISOString().slice(0,10)!==due || due < today)
      throw Error("Rückgabefrist prüfen");
  }
  if (action === "extend") {
    // Affect only this holder's units due on the selected day. Never move another term.
    const selected = lots.filter(l=>l.holder===holder && l.due===previousDue && !l.custody);
    if (due <= previousDue || selected.reduce((sum,lot)=>sum+lot.quantity,0)!==quantity)
      throw Error("Ausleihe oder Frist prüfen");
    for (const lot of selected) lot.due=due;
  } else if (action === "return" || action === "missing" || action === "broken") {
    let remaining = quantity;
    // Default to earliest first. An explicit selection may never consume
    // another due date, even if more stock is held by this borrower.
    const target=returnDue==="undated"?"":returnDue;
    const matching=lots.filter(l=>l.holder===holder&&(!returnDue||l.due===target)&&(allocation?l.custody?.id===allocation:!l.custody));
    for (const lot of matching.sort((a,b)=>a.due.localeCompare(b.due))) {
      const part = Math.min(lot.quantity,remaining);
      lot.quantity -= part;
      remaining -= part;
    }
    if (remaining) throw Error("Zu viele Rückgaben");
    const returned = move(next.stock,"return",quantity,holder);
    next.stock = action==="return" ? returned : move(returned,action==="missing"?"loss":"damage",quantity);
  } else if(action==="consume") {
    next.stock=move(next.stock,"loss",quantity);
  } else if (action === "discard") {
    next.stock = move(move(next.stock,"repair",quantity),"loss",quantity);
  } else {
    next.stock = move(next.stock,action,quantity,holder);
    if (action==="issue") lots.push({holder,quantity,due,...(custody?{custody}:{})});
  }
  next.detail = action==="issue" || onLoan(action) ? holder : "";
  next.movementNote = note.trim();
  next.lots = lots.filter(l=>l.quantity>0);
  loans(next);
  assertTracking(next);
  return next;
}

// Group repeat issues to one borrower on the same day in a single pass.
export function byBorrower(item:Inventory) {
  const groups = new Map<string, Map<string,number>>();
  for(const {holder,due,quantity} of loans(item)){
    let dates = groups.get(holder);
    if(!dates) groups.set(holder,dates=new Map());
    dates.set(due,(dates.get(due)??0)+quantity);
  }
  return Array.from(groups,([holder,dates])=>({
    holder, quantity:item.stock.loans[holder], dates:Array.from(dates).sort(([a],[b])=>a.localeCompare(b))
  }));
}

// Calendar dates are already in the club's time zone. Count today plus six days.
export function shiftDay(date:string, days:number) {
  const d=new Date(date+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}

export function returnWindow(item:Inventory,today:string,until:string) {
  let late=0, soon=0, firstLate="", firstSoon="";
  for(const {quantity,due} of loans(item)){
    if(!due)continue;
    if(due<today){
      late+=quantity;
      if(!firstLate||due<firstLate)firstLate=due;
    }else if(due<=until){
      soon+=quantity;
      if(!firstSoon||due<firstSoon)firstSoon=due;
    }
  }
  return {late,soon,firstLate,firstSoon};
}

// Count serviceable units in the store only. Outstanding loans and units in
// repair are accounted for separately and never enter this adjustment.
export function stocktake(item:Inventory, counted:number, today:string, reason:string):Inventory {
  if(item.archived || !Number.isSafeInteger(counted) || counted<0 || counted>9999999 ||
     reason.length>300 || reason.includes("\0")) throw Error("Zählung prüfen");
  loans(item);
  assertTracking(item);
  // A physical count includes the units reserved in the store, not just free-to-promise units.
  const delta=counted-physicalAvailable(item.stock);
  if(delta && !reason.trim()) throw Error("Begründung erforderlich");
  const next=delta ? book(item,delta>0?"receive":"loss",Math.abs(delta),"","",today,"",reason) :
    {...item,detail:"",movementNote:reason.trim()};
  delete next.batchId;
  assertTracking(next);
  return {...next,lastCount:today};
}

export type MovementEntry={
  revision:number; action:string; when:string; instant:string; by:string;
  holder:string; note:string; free:number; total:number; borrowed:number; reserved:number; repair:number;
  previousFree:number|null; changes:string[];
};
export type MovementPage={entries:MovementEntry[]; next:number|null};

export const stockFilters = {
  all: "Aktiv", late: "Überfällig", soon: "Nächste 7 Tage", out: "Ausgeliehen",
  repair: "Reparatur", low: "Nachbestellen", archive: "Archiv",
};
export type StockFilter = keyof typeof stockFilters;

export function stockFilter(value: string): StockFilter {
  return Object.hasOwn(stockFilters,value) ? value as StockFilter : "all";
}

/** Explicit partial or full team custody handover; no change to stock or holder total. Legacy custody is never inferred. */
export function transferCustody(item:Inventory,holder:string,quantity:number,source:string,sourceDue:string,due:string,today:string,note:string,custody:CustodyAllocation):Inventory{
  if(item.archived||!holder.startsWith("team:")||!validCustody(custody)||!Number.isSafeInteger(quantity)||quantity<1||!note.trim()||note.length>300||note.includes("\0"))throw Error("Übergabe prüfen");
  if(assertTracking(item)==="consumable")throw Error("Verbrauchsmaterial nicht ausleihbar");
  const date=new Date(due+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(due)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==due||due<today)throw Error("Rückgabefrist prüfen");
  if(!sourceDue||!(sourceDue==="undated"||/^\d{4}-\d{2}-\d{2}$/.test(sourceDue)))throw Error("Ausleihe wählen");
  const next=structuredClone(item),lots=loans(next),target=sourceDue==="undated"?"":sourceDue;
  const matches=lots.filter(l=>l.holder===holder&&l.due===target&&(source?l.custody?.id===source:!l.custody));
  let remaining=quantity;for(const lot of matches){const take=Math.min(remaining,lot.quantity);lot.quantity-=take;remaining-=take;}if(remaining)throw Error("Zu viele Übergaben");
  next.lots=[...lots.filter(l=>l.quantity>0),{holder,quantity,due,custody}];delete next.batchId;next.detail=holder;next.movementNote=note.trim();loans(next);assertTracking(next);return next;
}
