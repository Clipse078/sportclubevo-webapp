// Adapters supply authenticated issuer IDs and validated CHF statement entries.
// Never derive an issuer from a payment reference or an uploaded file.
type Credit = {
  key: string;
  reference: string;
  account: string;
  date: string;
  amountMinor: number;
  reason: string;
};
type Invoice = {
  issuerId: string;
  reference: string;
  account: string;
  status: string;
  dispatch: string | null;
  amountMinor: number;
  issuedOn: string;
};

export function matchCredits<T extends Invoice>(
  issuerId: string,
  records: readonly Credit[],
  invoices: readonly T[],
  seen: ReadonlySet<string>,
) {
  const index = new Map<string, T | null>();
  for (const invoice of invoices) {
    if (!issuerId || invoice.issuerId !== issuerId) continue;
    const ref = invoice.reference;
    index.set(ref, index.has(ref) ? null : invoice);
  }
  const keys = new Set<string>();
  const refs = new Set<string>();
  const duplicateKeys = new Set<string>();
  const duplicateRefs = new Set<string>();
  for (const { key, reference } of records) {
    if (keys.has(key)) duplicateKeys.add(key);
    if (refs.has(reference)) duplicateRefs.add(reference);
    keys.add(key);
    refs.add(reference);
  }
  return records.map(({ date, key, reference, account, amountMinor, reason }) => {
    const row = index.get(reference);
    if (!reason) {
      if (!key || !reference || !date) reason = "Buchung unvollständig";
      else if (seen.has(key)) reason = "Bereits verbucht";
      else if (row === null) reason = "Rechnung nicht eindeutig";
      else if (!row) reason = "Keine passende Rechnung";
      else if (duplicateKeys.has(key) || duplicateRefs.has(reference))
        reason = "Mehrfach im Auszug";
      else if (!account || row.account !== account) reason = "Konto abweichend";
      else if (row.status !== "OPEN" || row.dispatch !== null)
        reason = "Rechnung nicht verfügbar";
      else if (date < row.issuedOn) reason = "Vor Rechnungsdatum";
      else if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || amountMinor !== row.amountMinor)
        reason = "Betrag abweichend";
    }
    return { row, key, date, reference, amountMinor, reason };
  });
}

export function canRemind(row: {
  status: string;
  dispatch: string | null;
  sent: boolean;
  email: string;
  dueOn: string;
  remindedOn: string | null;
}, day: string) {
  return row.status === "OPEN" && row.dispatch === null && !!row.email &&
    row.sent && row.dueOn < day && (!row.remindedOn || row.remindedOn < day);
}
