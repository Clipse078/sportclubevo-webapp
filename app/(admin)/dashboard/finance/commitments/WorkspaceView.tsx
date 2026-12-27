import financeStyles from "@/components/admin/finance/overview.module.css";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { FinanceCommitmentWorkspacePanel } from "@/components/admin/finance/commitment/FinanceCommitmentWorkspacePanel";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { loadFinanceCommitmentWorkspaceSnapshot } from "@/lib/finance/services/finance-commitment-query-service";
import { canViewFinanceCommitments } from "@/lib/finance/commitment/finance-commitment-authorization";
import { prisma } from "@/lib/db/prisma";



type PageProps = {
  searchParams: Promise<{
    yearId?: string;
    page?: string;
    lifecycle?: string;
    approval?: string;
    q?: string;
  }>;
};

export async function FinanceCommitmentsPage({ inline=false, SceWorkspaceChrome:FrameSceWorkspaceChrome=SceWorkspaceChrome, FinanceWorkspaceTabs:FrameFinanceWorkspaceTabs=FinanceWorkspaceTabs, searchParams }: PageProps & {inline?:boolean;SceWorkspaceChrome?:typeof SceWorkspaceChrome;FinanceWorkspaceTabs?:typeof FinanceWorkspaceTabs}) {
  const t = await getTranslations("Finance");
  const workspace = await loadFinanceWorkspaceContext();
  const params = await searchParams;

  if (!workspace.showCommitmentsNav || !canViewFinanceCommitments(workspace.ctx)) {
    redirect("/dashboard/finance");
  }

  const commitmentsEnabled = workspace.enabledCapabilities.has("COMMITMENTS");
  if (!commitmentsEnabled) {
    redirect("/dashboard/finance");
  }

  const page = params.page ? Number.parseInt(params.page, 10) : 1;

  const snapshot = await loadFinanceCommitmentWorkspaceSnapshot(prisma, workspace.ctx, {
    financeYearId: params.yearId ?? null,
    page: Number.isFinite(page) ? page : 1,
    lifecycleStatus: params.lifecycle ?? null,
    approvalStatus: params.approval ?? null,
    search: params.q ?? null,
  });

  const accounts = await prisma.financialAccount.findMany({
    where: {
      tenantId: workspace.ctx.tenantId,
      lifecycle: "ACTIVE",
      canonicalSemantic: { in: ["INCOME", "EXPENSE"] },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const content = <>
        <FinanceCommitmentWorkspacePanel
          inline={inline}
          snapshot={snapshot}
          accounts={accounts}
          formattingLocale={workspace.formattingLocale}
        />
      </>;
  if (inline) return content;
  return (
    <PageShell>
      <FrameSceWorkspaceChrome
        className={financeStyles.overview}
        breadcrumbs={[
          { label: t("breadcrumbs.dashboard"), href: "/dashboard" },
          { label: t("breadcrumbs.finance"), href: "/dashboard/finance" },
          { label: t("breadcrumbs.commitments") },
        ]}
        header={{
          title: t("commitments.workspace.pageTitle"),
          description: t("commitments.workspace.pageDescription"),
        }}
        contextTabs={
          <FrameFinanceWorkspaceTabs
            showInvoices={workspace.canAdmin}
            showStructure={workspace.canStructure}
            showReporting={workspace.showReportingNav}
            showBudget={workspace.showBudgetNav}
            showActuals={workspace.showActualsNav}
            showForecast={workspace.showForecastNav}
            showCommitments={workspace.showCommitmentsNav}
            showSettings={workspace.canAdmin || workspace.canStructure || workspace.canPolicyManage}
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
      {content}
    </FrameSceWorkspaceChrome>
    </PageShell>
  );
}
