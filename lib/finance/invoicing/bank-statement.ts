import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { authorize, InvoiceError } from "./service";
import { matchEntries, parseBankFile } from "./reconcile";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export async function receiveStatement(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  linkId: string,
  xml: string,
) {
  authorize(ctx);
  const { tenantId, userId } = ctx;
  const { lines, accounts, format } = parseBankFile(xml);
  if (
    format !== "053" ||
    !accounts.size ||
    accounts.size > 50 ||
    [...accounts.keys()].some(
      (a) => !/^([A-Z]{2})[0-9]{2}[A-Z0-9]{10,30}$/.test(a),
    )
  )
    throw new InvoiceError("Kontoauszug prüfen.");
  const fingerprint = digest(xml);
  return db.$transaction(
    async (tx) => {
      // Lock against disconnects and concurrent cron attempts.
      const active = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "ClubBankLink" WHERE id=${linkId} AND "tenantId"=${tenantId} AND "actorId"=${userId} AND state='ACTIVE' FOR UPDATE`;
      if (!active.length) throw new InvoiceError("Bankfreigabe fehlt.");
      const processed = await tx.clubBankStatement.count({
        where: { tenantId, linkId, digest: fingerprint },
      });
      if (processed) return 0;
      let count = 0;
      for (const [iban, balance] of accounts) {
        const incoming = lines.filter(
          (r) => r.account === iban && r.reason !== "Keine Gutschrift",
        );
        const result = await matchEntries(tx, ctx, incoming);
        const exceptions = result.lines
          .filter((r) => r.reason && r.reason !== "Bereits verbucht")
          .map((r) => ({
            reason: r.reason,
            number: r.number ?? null,
            date: r.date.slice(0, 10),
            amount: r.amountMinor,
            reference: r.reference.slice(-8),
          }));
        await tx.clubBankStatement.create({
          data: {
            tenantId,
            linkId,
            digest: fingerprint,
            account: digest(tenantId + ":" + iban),
            suffix: iban.slice(-4),
            asOf: balance.date,
            balance: balance.balance,
            applied: result.applied,
            exceptions,
          },
        });
        count += result.applied;
      }
      return count;
    },
    { timeout: 20000 },
  );
}
