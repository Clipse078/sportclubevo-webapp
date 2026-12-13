import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { PartyRegister } from "./PartyRegister";
import { registerData } from "@/lib/finance/invoicing/register";
import { listRuns } from "@/lib/finance/invoicing/runs";
import { invoiceAppearance } from "@/lib/finance/invoicing/appearance";
import { catalog, productList } from "@/lib/finance/invoicing/pricing";
import { FinanceSectionNav } from "@/components/admin/finance/FinanceSectionNav";
import { PageShell } from "@/components/ui/page";
import { prisma } from "@/lib/db/prisma";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { contacts, ledger } from "@/lib/finance/invoicing/service";
import { storedIssuerSchema, today } from "@/lib/finance/invoicing/model";
import { InvoiceWorkspace } from "./InvoiceWorkspace";

export const dynamic = "force-dynamic";

export default async function ClubInvoicesPage({searchParams}:{searchParams:Promise<{register?:string;recipient?:string}>}) {
  const { ctx, tenant } = await invoiceContext();
  const {register,recipient}=await searchParams;
  const mode=register==="customers"||register==="suppliers" ? register : null;
  const [profile, people, rows, appearance, runs] = await Promise.all([
    prisma.clubInvoiceProfile.findUnique({ where: { tenantId: ctx.tenantId } }),
    contacts(prisma, ctx),
    ledger(prisma, ctx),
    invoiceAppearance(tenant),
    mode ? [] : listRuns(prisma, ctx),
  ]);
  return (
    <PageShell>
      <SceWorkspaceChrome header={{title:"Rechnungsverwaltung"}} contextTabs={<FinanceSectionNav />}>
      {mode ? <PartyRegister key={ctx.tenantId+mode} initial={await registerData(prisma,ctx)}
        role={mode} tenantId={ctx.tenantId} day={today()} rows={rows} people={people} configured={!!profile}/> :
      <InvoiceWorkspace
        recipient={people.find(p=>p.key===recipient)}
        key={ctx.tenantId+(recipient??"")}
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
      />}
    </SceWorkspaceChrome>
    </PageShell>
  );
}
