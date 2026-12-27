import { ebicsPlan } from "@/lib/finance/ebics-plan";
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
  const access = await invoiceContext("read");
  const { ctx } = access;
  const [, pilot, overview] = await Promise.all([
    getTranslations("Finance.financeHub"),
    readPilotStatus(access).catch(() => null),
    readBankOverview(ctx).catch(() => null),
  ]);
  const plan=ebicsPlan(ctx.tenantId,process.env.SCE_EBICS_PROFILES);
  const content = <>
    <section className={styles.root}>
      <Receivables initialBank={overview} key={ctx.tenantId} bankOnly tenantId={ctx.tenantId} rows={[]} day={today()} filter="" />
      <BankPilot initial={pilot} key={"pilot-"+ctx.tenantId} tenantId={ctx.tenantId} />
      <details className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">EBICS · {plan?"Vorbereitet · nicht verbunden":"Nicht eingerichtet"}</summary>
        <p className="pt-2">Nur Lesezugriff · {plan?plan.downloads.map(d=>d.report).join(" / "):"camt.053 / camt.054"}. Kein automatischer Abruf und keine Zahlungsaufträge.</p>
        <p>Für die Einrichtung muss die Bank den Lesezugriff ohne Zusatzkosten bestätigen. Bis dahin den Kontoauszug als XML importieren.</p>
      </details>
    </section>
  </>;
  if (inline) return content;
  return <PageShell>
    <FrameSceWorkspaceChrome header={header} contextTabs={<FinanceSectionNav />}>
      {content}
    </FrameSceWorkspaceChrome>
    </PageShell>;
}
