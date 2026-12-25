import { available, move, type Stock, type Movement } from "./workflows";

export type Inventory = {
  title: string; category: string; location: string; variant?: string; note: string;
  responsible?: string; minimum: number; archived: boolean; stock: Stock;
  lots?: { holder: string; quantity: number; due: string }[];
  detail: string; sample?: boolean;
};
export const moves = {
  receive: "Zugang", issue: "Ausgabe", return: "Rückgabe", damage: "In Reparatur",
  repair: "Repariert", loss: "Verlust im Lager", missing: "Verlust bei Ausleihe"
};
export function loans(item: Inventory) {
  const entries = item.lots ?? Object.entries(item.stock.loans).map(([holder,quantity])=>({holder,quantity,due:""}));
  const totals = new Map<string,number>();
  for (const lot of entries) {
    if (!Number.isSafeInteger(lot.quantity) || lot.quantity < 1) throw Error("Ungültige Ausleihe");
    totals.set(lot.holder,(totals.get(lot.holder)??0)+lot.quantity);
  }
  if (totals.size !== Object.keys(item.stock.loans).length ||
      Array.from(totals).some(([key,qty])=>item.stock.loans[key]!==qty)) throw Error("Bestand prüfen");
  return entries;
}
export function book(item: Inventory, action: keyof typeof moves, quantity: number, holder: string, due: string, today: string): Inventory {
  if (item.archived || !Object.hasOwn(moves,action)) throw Error("Keine Buchung möglich");
  const next = structuredClone(item);
  const lots = loans(next);
  const borrowed = action === "issue" || action === "return" || action === "missing";
  if (action === "issue") {
    const d = new Date(due+"T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(+d) || d.toISOString().slice(0,10)!==due || due < today)
      throw Error("Rückgabefrist prüfen");
    lots.push({holder,quantity,due});
  }
  if (action === "return" || action === "missing") {
    let remaining = quantity;
    for (const lot of lots.filter(l=>l.holder===holder).sort((a,b)=>a.due.localeCompare(b.due))) {
      const part = Math.min(lot.quantity,remaining);
      lot.quantity -= part;
      remaining -= part;
    }
    if (remaining) throw Error("Zu viele Rückgaben");
  }
  next.stock = action === "missing"
    ? move(move(next.stock,"return",quantity,holder),"loss",quantity)
    : move(next.stock,action as Movement,quantity,holder);
  next.detail = borrowed ? holder : "";
  next.lots = lots.filter(l=>l.quantity>0);
  loans(next);
  available(next.stock);
  return next;
}
