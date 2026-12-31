/** Reservations are serviceable units kept in the store for an exact submitted request. Legacy snapshots have no reservations. */
export type Stock = { total: number; repair: number; loans: Record<string, number>; reservations?: Record<string, number> };
export type Movement = "receive" | "issue" | "return" | "damage" | "repair" | "loss";
const reservationKey = /^[\w-]{1,110}$/;
function validReservationKey(id: string) {
  return reservationKey.test(id) && !Object.hasOwn(Object.prototype, id);
}
export function reserved(stock: Stock): number {
  const entries = stock.reservations;
  if (entries === undefined) return 0;
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) throw Error("Ungültige Reservierung");
  let sum = 0;
  for (const [id, quantity] of Object.entries(entries)) {
    if (!validReservationKey(id) || !Number.isSafeInteger(quantity) || quantity < 1) throw Error("Ungültige Reservierung");
    sum += quantity;
    if (!Number.isSafeInteger(sum)) throw Error("Ungültige Reservierung");
  }
  return sum;
}
/** All physical serviceable units in the store, including reserved stock. */
export function physicalAvailable(stock: Stock): number {
  const counts = [stock.total, stock.repair, ...Object.values(stock.loans)];
  if (counts.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error("Ungültiger Bestand");
  const physical = stock.total - stock.repair - Object.values(stock.loans).reduce((a,b) => a+b, 0);
  if (!Number.isSafeInteger(physical) || physical < 0) throw Error("Bestand reicht nicht aus");
  return physical;
}
export function available(stock: Stock): number {
  const free = physicalAvailable(stock) - reserved(stock);
  if (!Number.isSafeInteger(free) || free < 0) throw Error("Bestand reicht nicht aus");
  return free;
}
/** Reserve/release only the exact request's quantity. Never consume another request's balance. */
export function reserveStock(stock: Stock, requestId: string, quantity: number): Stock {
  if (!validReservationKey(requestId) || !Number.isSafeInteger(quantity) || quantity < 1 ||
      Object.hasOwn(stock.reservations ?? {}, requestId) || available(stock) < quantity) throw Error("Reservierung prüfen");
  const next = { ...stock, reservations: { ...stock.reservations, [requestId]: quantity } };
  available(next);
  return next;
}
export function releaseStock(stock: Stock, requestId: string, quantity: number): Stock {
  available(stock);
  if (!validReservationKey(requestId) || !Number.isSafeInteger(quantity) || quantity < 1 ||
      !stock.reservations || !Object.hasOwn(stock.reservations, requestId) ||
      stock.reservations[requestId] !== quantity) throw Error("Reservierung prüfen");
  const reservations = { ...stock.reservations };
  delete reservations[requestId];
  const next = { ...stock, reservations };
  available(next);
  return next;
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
    if (target === "submitted" && record.state === "draft") return target;
    if (target === "withdrawn" && ["submitted", "returned"].includes(record.state)) return target;
  }
  if (actor === record.reviewer && record.state === "submitted") {
    if (target === "approved" || target === "returned" || target === "rejected") {
      if (!reason.trim()) throw Error("Begründung erforderlich");
      return target;
    }
  }
  throw Error("Diese Aktion ist nicht zulässig");
}

