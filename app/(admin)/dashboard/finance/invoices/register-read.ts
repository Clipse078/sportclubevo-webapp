"use server";

import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { registerPage, type RegisterRequest } from "@/lib/finance/invoicing/register-page";
import { contacts, registerInvoices } from "@/lib/finance/invoicing/service";
import { registerData } from "@/lib/finance/invoicing/register";

export async function readRegisterPage(tenantId: string, input: RegisterRequest) {
  const { ctx } = await invoiceContext();
  if (tenantId !== ctx.tenantId) return null;
  return registerPage(prisma, ctx, input);
}

export async function readRegisterAccount(tenantId: string, key: string) {
  const { ctx } = await invoiceContext();
  if (tenantId !== ctx.tenantId || typeof key !== "string" || !key || key.length > 200) return null;
  const [data, people, rows] = await Promise.all([
    registerData(prisma, ctx, true, key),
    contacts(prisma, ctx, [key]),
    registerInvoices(prisma, ctx, key),
  ]);
  return { data, people, rows };
}

// Load candidate profiles only when a user explicitly opens the contact form.
export async function readRegisterSources(tenantId: string) {
  const { ctx } = await invoiceContext();
  if (tenantId !== ctx.tenantId) return null;
  const [people, saved] = await Promise.all([
    contacts(prisma,ctx),
    prisma.clubFinanceParty.findMany({where:{tenantId,source:{not:null}},select:{source:true}}),
  ]);
  const used = new Set(saved.map(row => row.source));
  return people.filter(p => !p.key.startsWith("party:") && !used.has(p.key)).map(
    ({key,name,email,street,houseNumber,postalCode,city,countryCode}) =>
      ({key,name,email,street,houseNumber,postalCode,city,countryCode}),
  );
}
