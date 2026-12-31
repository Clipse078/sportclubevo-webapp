import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { listRuns } from "@/lib/finance/invoicing/runs";
import { invoiceAppearance } from "@/lib/finance/invoicing/appearance";
import { catalog, productList } from "@/lib/finance/invoicing/pricing";
import { FinanceSectionNav } from "@/components/admin/finance/FinanceSectionNav";
import { PageShell } from "@/components/ui/page";
import { prisma } from "@/lib/db/prisma";
import { canReviewSponsorInvoiceHandoff } from "@/lib/finance/invoicing/sponsor-handoff-access";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { contacts, ledger } from "@/lib/finance/invoicing/service";
import { packInvoiceContacts } from "@/lib/finance/invoicing/contact-transport";
import { storedIssuerSchema, today } from "@/lib/finance/invoicing/model";
import { InvoiceWorkspace } from "./InvoiceWorkspace";
import { MembershipTariffPreview } from "./MembershipTariffPreview";
import { FeeWorkflow } from "./FeeWorkflow";
import { hasFinancePermission } from "@/lib/finance/finance-authorization";
import { canReviewMembershipFamily } from "@/lib/finance/invoicing/family-access";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { membershipDayForTenant } from "@/lib/people/membership-validation";



export async function ClubInvoicesPage({inline=false, header, memberSeason, SceWorkspaceChrome:FrameSceWorkspaceChrome=SceWorkspaceChrome, searchParams}:{inline?:boolean;header?:{title:string};memberSeason?:string;SceWorkspaceChrome?:typeof SceWorkspaceChrome;searchParams:Promise<{register?:string;recipient?:string;compose?:string}>}) {
  const { ctx, tenant } = await invoiceContext("read");
  const {register,recipient,compose}=await searchParams;
  const mode=register==="customers"||register==="suppliers" ? register : null;

  if (mode) {
    const [{ PartyRegister }, { registerData }] = await Promise.all([import("./PartyRegister"), import("@/lib/finance/invoicing/register")]);
    const [profile, people, rows, initial] = await Promise.all([
      prisma.clubInvoiceProfile.findUnique({ where: { tenantId: ctx.tenantId }, select: {tenantId: true} }),
      contacts(prisma, ctx),
      ledger(prisma, ctx),
      registerData(prisma, ctx),
    ]);
    const registerContent = <PartyRegister key={ctx.tenantId+mode} initial={initial} role={mode}
      tenantId={ctx.tenantId} day={today()} rows={rows} people={people} configured={!!profile} />;
    if (inline) return registerContent;
    return (
      <PageShell>
        <FrameSceWorkspaceChrome header={header} contextTabs={<FinanceSectionNav />}>
          {registerContent}
        </FrameSceWorkspaceChrome>
      </PageShell>
    );
  }
  const showHandoff=compose !== "invoice" && canReviewSponsorInvoiceHandoff(ctx);
  const [profile, people, rows, appearance, runs, deals] = await Promise.all([
    prisma.clubInvoiceProfile.findUnique({ where: { tenantId: ctx.tenantId } }),
    contacts(prisma, ctx, undefined, Boolean(memberSeason)),
    ledger(prisma, ctx),
    invoiceAppearance(tenant),
    listRuns(prisma, ctx),
    showHandoff ? import("@/lib/sponsoring/engagements/read").then(({ readFinanceDeals }) => readFinanceDeals(ctx)) : null,
  ]);
  const EngagementDesk = showHandoff && deals?.length ? (await import("@/components/admin/sponsoring/EngagementDesk")).EngagementDesk : null;
  const content = <>
      {showHandoff && (deals!==null ? !!deals.length && EngagementDesk && <EngagementDesk finance deals={deals} day={today()} debtors={people.filter(p=>p.key.startsWith("sponsor:"))} /> :
        <section id="sponsor-invoice-requests" className="mb-5 rounded-2xl border border-[var(--border)] p-4"><h2 className="font-semibold">Rechnungsanforderungen</h2><p role="alert" className="text-sm">Sponsoring-Abrechnung derzeit nicht verfügbar.</p></section>)}
      <FeeWorkflow key={JSON.stringify([ctx.tenantId, memberSeason])}>
      {memberSeason && hasFinancePermission(ctx, PERMISSIONS.PEOPLE_VIEW) && (
        <MembershipTariffPreview key={ctx.tenantId} tenantId={ctx.tenantId} defaultDay={membershipDayForTenant(new Date(), tenant.timezone)} />
      )}
      <InvoiceWorkspace
        unified={inline}
        memberSeason={memberSeason}
        canReviewFamily={canReviewMembershipFamily(ctx)}
        createInvoice={compose==="invoice"}
        recipient={people.find(p=>p.key===recipient)}
        key={JSON.stringify([ctx.tenantId,recipient,memberSeason,compose==="invoice",canReviewMembershipFamily(ctx)])}
        tenantId={ctx.tenantId}
        name={tenant.name}
        products={productList.parse(profile?.products ?? [])}
        tariffs={catalog.parse(profile?.tariffs ?? [])}
        initial={profile ? storedIssuerSchema.parse(profile.issuer) : null}
        appearance={appearance}
        people={memberSeason ? packInvoiceContacts(people) : people}
        rows={rows}
        runs={runs}
        day={today()}
      />
      </FeeWorkflow>
    </>;
  if (inline) return content;
  return (
    <PageShell>
      <FrameSceWorkspaceChrome header={header} contextTabs={<FinanceSectionNav />}>
      {content}
    </FrameSceWorkspaceChrome>
    </PageShell>
  );
}
