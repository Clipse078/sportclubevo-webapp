import { invoiceContext } from "@/lib/finance/invoicing/access";
import { InvoiceError } from "@/lib/finance/invoicing/service";
import { reconcile } from "@/lib/finance/invoicing/reconcile";
import { prisma } from "@/lib/db/prisma";
export async function POST(req: Request) {
  const fail = (error: string, status = 400) =>
    Response.json({ error }, { status });
  const token = req.headers.get("x-sce-preview");
  if (
    !token ||
    req.headers.get("origin") !== new URL(req.url).origin ||
    req.headers.get("content-type") !== "application/xml" ||
    !req.body
  )
    return fail("Anfrage ungültig.", 403);
  const access = await invoiceContext().catch(() => null);
  if (!access || access.ctx.tenantId !== req.headers.get("x-sce-tenant"))
    return fail("Zugriff prüfen.", 403);
  try {
    const reader = req.body.getReader(),
      decoder = new TextDecoder("utf-8", { fatal: true });
    let xml = "",
      bytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 4194304) {
        await reader.cancel();
        return fail("Maximal 4 MB.", 413);
      }
      xml += decoder.decode(value, { stream: true });
    }
    return Response.json(
      await reconcile(prisma, access.ctx, xml + decoder.decode(), token),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return fail(
      e instanceof InvoiceError
        ? e.message
        : "Abgleich fehlgeschlagen. Bitte Datei und Rechnungsstatus prüfen.",
    );
  }
}
