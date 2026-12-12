import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { ctx } = await invoiceContext();
  const { id } = await params;
  const row = await prisma.clubInvoice.findFirst({
    where: { tenantId: ctx.tenantId, id },
    select: { pdf: true, number: true },
  });
  if (!row) return new Response(null, { status: 404 });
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
