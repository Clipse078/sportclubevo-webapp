import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { readBankOverview, readPilotStatus } from "../invoices/bank-read";
import { BankPilot } from "../invoices/BankPilot";
import { PageShell } from "@/components/ui/page";
import { FinanceSectionNav } from "@/components/admin/finance/FinanceSectionNav";
import { invoiceContext } from "@/lib/finance/invoicing/access";
import { today } from "@/lib/finance/invoicing/model";
import { Receivables } from "../invoices/Receivables";
import styles from "../invoices/invoices.module.css";
import { getTranslations } from "next-intl/server";



export async function BankingPage({inline=false, header, SceWorkspaceChrome:FrameSceWorkspaceChrome=SceWorkspaceChrome}: {inline?:boolean;header?:{title:string};SceWorkspaceChrome?:typeof SceWorkspaceChrome}) {
  const access = await invoiceContext();
  const { ctx } = access;
  const [t, pilot, overview] = await Promise.all([
    getTranslations("Finance.financeHub"),
    readPilotStatus(access).catch(() => null),
    readBankOverview(ctx).catch(() => null),
  ]);
  const content = <>
    <section className={styles.root}>
      {inline && <h2 className="sce-type-page-title">{t("banking")}</h2>}
      <BankPilot initial={pilot} key={"pilot-"+ctx.tenantId} tenantId={ctx.tenantId} />
      <Receivables initialBank={overview} key={ctx.tenantId} bankOnly tenantId={ctx.tenantId} rows={[]} day={today()} filter="" />
    </section>
  </>;
  if (inline) return content;
  return <PageShell>
    <FrameSceWorkspaceChrome header={header} contextTabs={<FinanceSectionNav />}>
      {content}
    </FrameSceWorkspaceChrome>
    </PageShell>;
}
