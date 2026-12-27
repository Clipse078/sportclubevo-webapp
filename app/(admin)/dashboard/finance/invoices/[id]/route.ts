import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await invoiceContext().catch(() => null);
  if (!access) return new Response(null, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  const { ctx } = access;
  const { id } = await params;
  const row = await prisma.clubInvoice.findFirst({
    where: { tenantId: ctx.tenantId, id },
    select: { pdf: true, number: true },
  });
  if (!row) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const latest = await invoiceContext().catch(() => null);
  if (!latest || latest.ctx.tenantId !== ctx.tenantId || latest.ctx.userId !== ctx.userId)
    return new Response(null, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  return new Response(new Uint8Array(row.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition":
        'inline; filename="Rechnung-' + row.number + '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
