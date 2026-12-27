import { BankSetup } from "../invoices/BankSetup";
import { invoiceAppearance } from "@/lib/finance/invoicing/appearance";
import { storedIssuerSchema } from "@/lib/finance/invoicing/model";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/ui/page";
import financeStyles from "@/components/admin/finance/overview.module.css";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceCommitmentApprovalPolicySettingsSection } from "@/components/admin/finance/commitment/FinanceCommitmentApprovalPolicySettingsSection";
import { FinanceSettingsPanel } from "@/components/admin/finance/FinanceSettingsPanel";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import {
  FINANCE_SYSTEM_CAPABILITY_KEYS,
  isFinanceCapabilityImplemented,
} from "@/lib/finance/capability-registry";
import {
  listFinanceYearsForSettings,
} from "@/lib/finance/services/finance-year-service";
import { formatFinanceYearDateInputValue, nextFinanceYearDates } from "@/lib/finance/setup/finance-year-date-input";
import { prisma } from "@/lib/db/prisma";
import { canReadFinanceCommitmentPolicy } from "@/lib/finance/commitment/finance-commitment-authorization";
import { loadFinanceCommitmentApprovalPolicyReadModel } from "@/lib/finance/services/finance-commitment-approval-policy-service";

export const dynamic = "force-dynamic";

export default async function FinanceSettingsPage() {
  const t = await getTranslations("Finance");
  const workspace = await loadFinanceWorkspaceContext();

  if (!workspace.canAdmin && !workspace.canStructure && !workspace.canPolicyManage) {
    notFound();
  }

  const [bank, yearRows, approvalPolicy] = await Promise.all([
    workspace.canAdmin ? Promise.all([
      prisma.clubInvoiceProfile.findUnique({where:{tenantId:workspace.ctx.tenantId},select:{issuer:true}}),
      invoiceAppearance(workspace.tenant),
    ]) : null,
    workspace.canAdmin ? listFinanceYearsForSettings(prisma,workspace.ctx) : [],
    (workspace.canAdmin || workspace.canPolicyManage) && canReadFinanceCommitmentPolicy(workspace.ctx)
      ? loadFinanceCommitmentApprovalPolicyReadModel(prisma,workspace.ctx) : null,
  ]);
  const existingYears = yearRows.map(year=>({
    id:year.id,name:year.name,
    startDate:formatFinanceYearDateInputValue(year.startDate),
    endDate:formatFinanceYearDateInputValue(year.endDate),
    periodEditable:year.periodEditable,
  }));
  const config = workspace.snapshot.configuration;
  const policyProps = approvalPolicy ? {
    enabled: approvalPolicy.enabled,
    thresholdAmountMinor: approvalPolicy.thresholdAmountMinor,
    thresholdCurrency: approvalPolicy.thresholdCurrency ?? approvalPolicy.baseCurrency ?? "",
    baseCurrency: approvalPolicy.baseCurrency,
    canManage: approvalPolicy.canManage,
  } : null;
  const canCompleteSetup =
    workspace.canAdmin &&
    Boolean(config?.baseCurrency) &&
    existingYears.length > 0 &&
    config?.setupStatus !== "CONFIGURED";

  const capabilityRows = FINANCE_SYSTEM_CAPABILITY_KEYS.map((capability) => ({
    capability,
    enabled: workspace.enabledCapabilities.has(capability),
    configurable:
      isFinanceCapabilityImplemented(capability) && workspace.canAdmin,
  }));

  const newYearDraftDefaults = nextFinanceYearDates(existingYears);

  return (
    <PageShell>
      <SceWorkspaceChrome className={financeStyles.overview}
        breadcrumbs={[
          { label: t("breadcrumbs.dashboard"), href: "/dashboard" },
          { label: t("breadcrumbs.finance"), href: "/dashboard/finance" },
          { label: t("breadcrumbs.settings") },
        ]}
        header={{

          title: t(workspace.canAdmin || workspace.canStructure ? "settings.title" : "settings.approvalPolicy.title"),
          description: t(workspace.canAdmin || workspace.canStructure ? "settings.description" : "settings.approvalPolicy.help"),
        }}
        contextTabs={
          <FinanceWorkspaceTabs
            showInvoices={workspace.canAdmin}
            showStructure={workspace.canStructure}
            showReporting={workspace.showReportingNav}
            showBudget={workspace.showBudgetNav}
            showActuals={workspace.showActualsNav}
            showForecast={workspace.showForecastNav}
            showCommitments={workspace.showCommitmentsNav}
            showSettings
            labels={{
              overview: t("nav.overview"),
              structure: t("nav.structure"),
              reporting: t("nav.reports"),
              budget: t("nav.budget"),
              actuals: t("nav.actuals"),
              forecast: t("nav.forecast"),
              commitments: t("nav.commitments"),
              settings: t("nav.structure_settings"),
            }}
            ariaLabel={t("contextTabsAria")}
          />
        }
      >
        {bank && (
          <BankSetup
            key={workspace.ctx.tenantId}
            tenantId={workspace.ctx.tenantId}
            name={workspace.tenant.name}
            initial={bank[0] ? storedIssuerSchema.parse(bank[0].issuer) : null}
            appearance={bank[1]}
          />
        )}
        {workspace.canAdmin ? (
          <FinanceSettingsPanel
            baseCurrency={config?.baseCurrency ?? null}
            canCompleteSetup={canCompleteSetup}
            capabilityRows={capabilityRows}
            existingYears={existingYears}
            newYearDraftDefaults={newYearDraftDefaults}
            commitmentApprovalPolicy={policyProps}
          />
        ) : (
          <>
            {workspace.canStructure && (
              <p className="text-sm text-[var(--muted)]">
                {t("settings.structureOnlyHint")}
              </p>
            )}
            {policyProps && <FinanceCommitmentApprovalPolicySettingsSection {...policyProps} />}
          </>
        )}
      </SceWorkspaceChrome>
    </PageShell>
  );
}
