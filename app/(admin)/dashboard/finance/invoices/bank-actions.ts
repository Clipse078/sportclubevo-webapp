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
import { readBankOverview } from "./bank-read";

async function session(tenantId: string) {
  const { ctx } = await invoiceContext();
  if (ctx.tenantId !== tenantId) throw Error("Verein prüfen");
  return ctx;
}
export async function bankOverview(tenantId: string) {
  const ctx = await session(tenantId);
  return readBankOverview(ctx);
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
