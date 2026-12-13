import { listRuns } from "@/lib/finance/invoicing/runs";
import { invoiceAppearance } from "@/lib/finance/invoicing/appearance";
import { catalog, productList } from "@/lib/finance/invoicing/pricing";
import Link from "next/link";
import { PageShell } from "@/components/ui/page";
import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { contacts, ledger } from "@/lib/finance/invoicing/service";
import { storedIssuerSchema, today } from "@/lib/finance/invoicing/model";
import { InvoiceWorkspace } from "./InvoiceWorkspace";

export const dynamic = "force-dynamic";

export default async function ClubInvoicesPage() {
  const { ctx, tenant } = await invoiceContext();
  const [profile, people, rows, appearance, runs] = await Promise.all([
    prisma.clubInvoiceProfile.findUnique({ where: { tenantId: ctx.tenantId } }),
    contacts(prisma, ctx),
    ledger(prisma, ctx),
    invoiceAppearance(tenant),
    listRuns(prisma, ctx),
  ]);
  return (
    <PageShell>
      <Link className="sce-link-primary text-sm" href="/dashboard/finance">
        Finanzen
      </Link>
      <InvoiceWorkspace
        key={ctx.tenantId}
        tenantId={ctx.tenantId}
        name={tenant.name}
        products={productList.parse(profile?.products ?? [])}
        tariffs={catalog.parse(profile?.tariffs ?? [])}
        initial={profile ? storedIssuerSchema.parse(profile.issuer) : null}
        appearance={appearance}
        people={people}
        rows={rows}
        runs={runs}
        day={today()}
      />
    </PageShell>
  );
}
