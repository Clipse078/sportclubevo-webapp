import type { PrismaClient, ClubBankLink } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { authorize } from "./service";
import { permissionValid, statements, providersForTenant } from "./blink";
import { receiveStatement } from "./bank-statement";
import { today } from "./model";

export async function syncBank(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  link: ClubBankLink,
  caller: { ip: string; agent: string },
) {
  authorize(ctx);
  if (
    link.tenantId !== ctx.tenantId ||
    !providersForTenant(ctx.tenantId).some(p=>p.id===link.provider) ||
    link.actorId !== ctx.userId ||
    !["ACTIVE", "PENDING", "RETRY"].includes(link.state)
  )
    throw Error("Unavailable");
  const where = { id: link.id, tenantId: ctx.tenantId, actorId: ctx.userId };
  const now = new Date();
  const changed = await db.clubBankLink.updateMany({
    where: { ...where, state: link.state, attemptedAt: link.attemptedAt },
    data: { attemptedAt: now },
  });
  if (!changed.count) throw Error("Concurrent sync");
  try {
    if (!(await permissionValid(link, caller))) throw Error("Consent required");
    const activated = await db.clubBankLink.updateMany({
      where: { ...where, state: link.state, attemptedAt: now },
      data: { state: "ACTIVE" },
    });
    if (!activated.count) throw Error("Stopped");
    const from = new Date(
      (link.syncedAt ?? link.createdAt).getTime() - 3 * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    let count = 0;
    for await (const xml of statements(link, from, today(), caller)) {
      count += await receiveStatement(db, ctx, link.id, xml);
    }
    await db.clubBankLink.updateMany({
      where: { ...where, state: "ACTIVE", attemptedAt: now },
      data: { syncedAt: now },
    });
    return count;
  } catch {
    await db.clubBankLink.updateMany({
      where: { ...where, state: "ACTIVE", attemptedAt: now },
      data: { state: "RETRY" },
    });
    throw Error("Bank sync incomplete");
  }
}
