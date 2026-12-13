"use server";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import {
  providers,
  providersForTenant,
  startPermission,
  revoke,
} from "@/lib/finance/invoicing/blink";
import { syncBank } from "@/lib/finance/invoicing/bank-sync";
import { z } from "zod";
const exception = z.object({
  reason: z.string(),
  amount: z.number(),
  number: z.string().nullable(),
  reference: z.string(),
  date: z.string(),
});

async function session(tenantId: string) {
  const { ctx } = await invoiceContext();
  if (ctx.tenantId !== tenantId) throw Error("Verein prüfen");
  return ctx;
}
export async function bankOverview(tenantId: string) {
  const ctx = await session(tenantId);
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
export async function changeBank(
  tenantId: string,
  action: "connect" | "sync" | "stop",
  id: string,
): Promise<{ url?: string; message?: string }> {
  const ctx = await session(tenantId);
  const h = await headers();
  const caller = {
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim(),
    agent: h.get("user-agent") ?? "",
  };
  if (!caller.ip || !caller.agent || !providers().length)
    return { message: "Bankverbindung nicht verfügbar." };
  try {
    if (action === "connect") {
      if (!providersForTenant(tenantId).some(p=>p.id===id)) return {message:"Bank für diesen Verein nicht freigeschaltet."};
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: ctx.userId },
        select: { email: true },
      });
      if (!user.email) throw Error();
      const existing = await prisma.clubBankLink.findFirst({
        where: { tenantId, provider: id, actorId: ctx.userId },
      });
      if (existing)
        return {
          message:
            "Diese Verbindung ist bereits eingerichtet oder wartet auf Freigabe.",
        };
      const linkId = randomUUID();
      const r = await startPermission(linkId, id, user.email, caller);
      await prisma.clubBankLink.create({
        data: {
          tenantId,
          actorId: ctx.userId,
          id: linkId,
          provider: id,
          bank: r.bank,
          state: "PENDING",
          permission: r.permissionId,
        },
      });
      return { url: r.authorizationUri };
    }
    const link = await prisma.clubBankLink.findFirstOrThrow({
      where: { id, tenantId },
    });
    if (action === "stop") {
      await prisma.clubBankLink.updateMany({
        where: { id, tenantId },
        data: { state: "STOPPED" },
      });
      try {
        await revoke(link, caller);
      } catch {
        return {
          message:
            "Abruf gestoppt. Bitte Freigabe zusätzlich im E-Banking widerrufen.",
        };
      }
      await prisma.clubBankLink.deleteMany({
        where: { id, tenantId, state: "STOPPED" },
      });
      return {
        message: "Verbindung getrennt. Verbuchte Zahlungen bleiben erhalten.",
      };
    }
    if (action === "sync" && link.actorId === ctx.userId) {
      const count = await syncBank(prisma, ctx, link, caller);
      return { message: "Abgleich abgeschlossen · " + count + " neu verbucht" };
    }
  } catch {
    return {
      message:
        "Vorgang nicht abgeschlossen. Bankfreigabe und Verbindungsstatus prüfen.",
    };
  }
  return { message: "Keine Änderung." };
}
