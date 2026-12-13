import { createHash } from "node:crypto";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { PrismaClient } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { authorize, InvoiceError } from "./service";
import { today } from "./model";

const hash = (...values: unknown[]) =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex");
type Xml = Record<string, unknown>;
const obj = (v: unknown): Xml =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Xml) : {};
const many = (v: unknown) =>
  (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(obj);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const compact = (v: unknown) => str(v).replace(/\s/g, "").toUpperCase();
function amount(v: unknown) {
  const a = obj(v),
    s = str(a["#text"]);
  if (a["@_Ccy"] !== "CHF" || !/^\d{1,10}(\.\d{1,2})?$/.test(s)) return 0;
  return Math.round(Number(s) * 100);
}
function invalid(): never {
  throw new InvoiceError(
    "Bitte einen gültigen camt.053- oder camt.054-Auszug hochladen.",
  );
}
export function credits(xml: string) {
  if (xml.length > 4194304 || /<!|__proto__|<constructor/i.test(xml)) invalid();
  let depth = 0;
  for (const [tag] of xml.matchAll(/<[^>]*>/g)) {
    if (tag.startsWith("<?") || tag.endsWith("/>")) continue;
    depth += tag.startsWith("</") ? -1 : 1;
    if (depth > 40 || depth < 0) invalid();
  }
  if (depth || XMLValidator.validate(xml) !== true) invalid();
  const doc = obj(
    new XMLParser({
      ignoreAttributes: false,
      parseTagValue: false,
      processEntities: false,
    }).parse(xml).Document,
  );
  const format =
    /^urn:iso:std:iso:20022:tech:xsd:camt\.(053|054)\.001\.\d{2}$/.exec(
      str(doc["@_xmlns"]),
    )?.[1];
  if (!format) invalid();
  const lines = [];
  for (const statement of many(
    format === "053"
      ? obj(doc.BkToCstmrStmt).Stmt
      : obj(doc.BkToCstmrDbtCdtNtfctn).Ntfctn,
  )) {
    const account = compact(obj(obj(statement.Acct).Id).IBAN);
    for (const e of many(statement.Ntry)) {
      const booking = obj(e.BookgDt);
      const date = str(booking.Dt) || str(booking.DtTm).slice(0, 10);
      const txs = many(e.NtryDtls).flatMap((d) => [
        ...many(d.TxDtls),
        ...many(obj(d.Btch).TxDtls),
      ]);
      const total = amount(e.Amt);
      const parts = txs.map((t) => {
        const detail = obj(obj(t.AmtDtls).TxAmt).Amt;
        if (
          t.Amt !== undefined &&
          detail !== undefined &&
          amount(t.Amt) !== amount(detail)
        )
          return 0;
        return amount(t.Amt ?? detail ?? (txs.length === 1 ? e.Amt : null));
      });
      const balanced =
        total > 0 &&
        parts.every((x) => x > 0) &&
        parts.reduce((a, b) => a + b, 0) === total;
      for (const [i, t] of (txs.length ? txs : [{} as Xml]).entries()) {
        const refs = obj(t.Refs);
        const id =
          str(refs.AcctSvcrRef) ||
          str(refs.TxId) ||
          (txs.length === 1 ? str(e.AcctSvcrRef) : "");
        const reference = compact(obj(obj(obj(t.RmtInf).Strd).CdtrRefInf).Ref);
        const reason =
          e.CdtDbtInd !== "CRDT" ||
          (t.CdtDbtInd !== undefined && t.CdtDbtInd !== "CRDT")
            ? "Keine Gutschrift"
            : [e, t].some(
                  (x) =>
                    x.RtrInf !== undefined ||
                    (x.RvslInd !== undefined &&
                      !["false", "0"].includes(str(x.RvslInd))),
                )
              ? "Rückbuchung"
              : (str(e.Sts) || str(obj(e.Sts).Cd)) !== "BOOK"
                ? "Nicht gebucht"
                : !/^\d{4}-\d\d-\d\d$/.test(date) ||
                    !Number.isFinite(Date.parse(date)) ||
                    new Date(date).toISOString().slice(0, 10) !== date ||
                    date > today()
                  ? "Buchungstag prüfen"
                  : !balanced
                    ? "CHF-Beträge prüfen"
                    : !id || /^(NOTPROVIDED|NONREF)$/i.test(id)
                      ? "Bank-ID fehlt"
                      : !reference
                        ? "Referenz fehlt"
                        : "";
        lines.push({
          date,
          account,
          id,
          reference,
          amountMinor: parts[i] || 0,
          reason,
        });
        if (lines.length > 2500)
          throw new InvoiceError("Maximal 2’500 Buchungen pro Datei.");
      }
    }
  }
  if (!lines.length) invalid();
  return lines;
}

export async function reconcile(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  xml: string,
  confirm: string,
) {
  authorize(ctx);
  const { tenantId, userId } = ctx;
  const records = credits(xml).map((x) => ({
    ...x,
    key: "bank-" + hash(tenantId, x.account, x.id),
  }));
  const invoices = await db.clubInvoice.findMany({
    where: { tenantId, reference: { in: records.map((x) => x.reference) } },
    select: {
      id: true,
      reference: true,
      number: true,
      status: true,
      amountMinor: true,
      issuedOn: true,
      dispatch: true,
      snapshot: true,
    },
  });
  const index = new Map(invoices.map((x) => [x.reference, x]));
  const seen = new Set(
    (
      await db.clubInvoiceEvent.findMany({
        where: { tenantId, id: { in: records.map((x) => x.key) } },
        select: { id: true },
      })
    ).map((x) => x.id),
  );
  const counts = new Map<string, number>();
  for (const r of records)
    for (const k of [r.key, r.reference])
      counts.set(k, (counts.get(k) || 0) + 1);
  const matches: {
    id: string;
    tenantId: string;
    actorId: string;
    invoiceId: string;
    kind: string;
    detail: string;
  }[] = [];
  const lines = records.map(
    ({ date, key, reference, account, amountMinor, reason }) => {
      const row = index.get(reference);
      if (!reason) {
        if (seen.has(key)) reason = "Bereits verbucht";
        else if (!row) reason = "Keine passende Rechnung";
        else if (counts.get(key) !== 1 || counts.get(reference) !== 1)
          reason = "Mehrfach im Auszug";
        else if (
          !account ||
          compact(obj(obj(row.snapshot).issuer).iban) !== account
        )
          reason = "Konto abweichend";
        else if (row.status !== "OPEN" || row.dispatch)
          reason = "Rechnung nicht verfügbar";
        else if (date < row.issuedOn) reason = "Vor Rechnungsdatum";
        else if (amountMinor !== row.amountMinor) reason = "Betrag abweichend";
        else
          matches.push({
            id: key,
            tenantId,
            actorId: userId,
            invoiceId: row.id,
            kind: "Bankzahlung",
            detail: date,
          });
      }
      return {
        date,
        number: row?.number,
        reference: reference.slice(0, 40),
        amountMinor,
        reason,
      };
    },
  );
  const ids = matches.map((x) => x.invoiceId);
  const token = hash(tenantId, userId, hash(xml), matches);
  const stale = "Daten geändert. Datei erneut prüfen.";
  if (confirm !== "preview") {
    if (!ids.length || token !== confirm) throw new InvoiceError(stale);
    await db.$transaction(
      async (tx) => {
        const result = await tx.clubInvoice.updateMany({
          where: { tenantId, id: { in: ids }, status: "OPEN", dispatch: null },
          data: { status: "PAID" },
        });
        if (result.count !== ids.length) throw new InvoiceError(stale);
        await tx.clubInvoiceEvent.createMany({ data: matches });
      },
      { timeout: 15000 },
    );
  }
  return { token, lines, applied: confirm === "preview" ? 0 : ids.length };
}
