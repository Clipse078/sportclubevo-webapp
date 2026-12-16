import "server-only";
import { prisma } from "@/lib/db/prisma";
import { providers, providersForTenant } from "@/lib/finance/invoicing/blink";
import { pilotBank, pilotRecommended } from "@/lib/finance/invoicing/bank-onboarding";
import { authorize } from "@/lib/finance/invoicing/service";
import type { invoiceContext } from "@/lib/finance/invoicing/access";
import { z } from "zod";
const exception = z.object({
  reason: z.string(),
  amount: z.number(),
  number: z.string().nullable(),
  reference: z.string(),
  date: z.string(),
});


type Access = Awaited<ReturnType<typeof invoiceContext>>;

export async function readPilotStatus({ ctx, tenant }: Access) {
  authorize(ctx);
  const { tenantId } = ctx;
  if (tenant.id !== tenantId) throw Error("Verein prüfen");
  const [profile,request]=await Promise.all([
    prisma.clubInvoiceProfile.findUnique({where:{tenantId},select:{issuer:true}}),
    prisma.clubBankOnboarding.findUnique({where:{tenantId_bank:{tenantId,bank:pilotBank}},select:{state:true}}),
  ]);
  return {name:tenant.name,recommended:pilotRecommended(tenant.key,profile?.issuer),
    state:request?.state==="CANCELLED" ? null : request?.state ?? null,
    available:providersForTenant(tenantId).some(p=>p.institution===pilotBank)};
}

export async function readBankOverview(ctx: Access["ctx"]) {
  authorize(ctx);
  const { tenantId } = ctx;
  const banks = providersForTenant(tenantId).map(({ id, name }) => ({ id, name }));
  if (!providers().length) return { banks, links: [] };
  const links = await prisma.clubBankLink.findMany({
    where: { tenantId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      actorId: true,
      bank: true,
      state: true,
      syncedAt: true,
      provider: true,
      statements: {
        where: { balance: { not: null } },
        distinct: ["account"],
        orderBy: [{ asOf: "desc" }, { createdAt: "desc" }],
        select: { account: true, suffix: true, asOf: true, balance: true },
      },
    },
  });
  if (!links.length) return { banks, links: [] };
  const recent = await prisma.clubBankStatement.findMany({
    where: { tenantId, NOT: { exceptions: { equals: [] } } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { linkId: true, suffix: true, exceptions: true },
  });
  return {
    banks,
    links: links.map((l) => ({
      id: l.id,
      provider: l.provider,
      bank: l.bank,
      state: l.state,
      own: l.actorId === ctx.userId,
      last: l.syncedAt?.toISOString(),
      accounts: l.statements.map((a) => ({
        suffix: a.suffix,
        date: a.asOf,
        balance: Number(a.balance),
      })),
      issues: recent
        .filter((r) => r.linkId === l.id)
        .flatMap((r) =>
          exception
            .array()
            .parse(r.exceptions)
            .map((e) => ({ ...e, suffix: r.suffix })),
        )
        .slice(0, 50),
    })),
  };
}
