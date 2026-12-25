export type Stock = { total: number; repair: number; loans: Record<string, number> };
export type Movement = "receive" | "issue" | "return" | "damage" | "repair" | "loss";
export function available(stock: Stock): number {
  const counts = [stock.total, stock.repair, ...Object.values(stock.loans)];
  if (counts.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error("Ungültiger Bestand");
  const free = stock.total - stock.repair - Object.values(stock.loans).reduce((a,b) => a+b, 0);
  if (free < 0) throw Error("Bestand reicht nicht aus");
  return free;
}
export function move(stock: Stock, action: Movement, quantity: number, holder = ""): Stock {
  available(stock);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw Error("Menge prüfen");
  const next = { ...stock, loans: { ...stock.loans } };
  switch (action) {
    case "receive": next.total += quantity; break;
    case "issue":
    case "return": {
      if (!/^(team|person):[\w-]{1,110}$/.test(holder)) throw Error("Empfänger wählen");
      const amount = (next.loans[holder] ?? 0) + (action === "issue" ? quantity : -quantity);
      if (amount < 0) throw Error("Rückgabe übersteigt Ausgabe");
      if (amount) next.loans[holder] = amount;
      else delete next.loans[holder];
      break;
    }
    case "damage": next.repair += quantity; break;
    case "repair": next.repair -= quantity; break;
    case "loss": next.total -= quantity; break;
    default: throw Error("Unbekannte Bewegung");
  }
  available(next);
  return next;
}

export type RequestState = "draft" | "submitted" | "returned" | "approved" | "rejected" | "withdrawn";
export type RequestRecord = { owner: string; reviewer: string; state: RequestState };
export function decide(record: RequestRecord, actor: string, target: RequestState, reason: string): RequestState {
  if (!actor || !record.owner || !record.reviewer || record.owner === record.reviewer)
    throw Error("Unabhängige Freigabe erforderlich");
  if (actor === record.owner) {
    if (target === "submitted" && ["draft", "returned"].includes(record.state)) return target;
    if (target === "withdrawn" && ["submitted", "returned"].includes(record.state)) return target;
  }
  if (actor === record.reviewer && record.state === "submitted") {
    if (target === "approved") return target;
    if (target === "returned" || target === "rejected") {
      if (!reason.trim()) throw Error("Begründung erforderlich");
      return target;
    }
  }
  throw Error("Diese Aktion ist nicht zulässig");
}
