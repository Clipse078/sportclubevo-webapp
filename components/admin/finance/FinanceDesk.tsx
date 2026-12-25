import Link from "next/link";
import Section from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import { prisma } from "@/lib/db/prisma";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { authorize } from "@/lib/finance/invoicing/service";
import { today } from "@/lib/finance/invoicing/model";
import s from "./overview.module.css";

const copy: Record<string,string[]> = {
  de:["Offene Rechnungen","Alle Zeiträume","überfällig","Sponsoring prüfen","Kontoauszug importieren"],
  fr:["Factures ouvertes","Toutes les périodes","en retard","Vérifier le sponsoring","Importer un relevé"],
  it:["Fatture aperte","Tutti i periodi","scadute","Verifica sponsor","Importa estratto conto"],
  en:["Open invoices","All periods","overdue","Review sponsorship","Import statement"],
};

export default async function FinanceDesk({ctx,locale}:{ctx:FinanceAuthContext;locale:string}) {
  authorize(ctx);
  const [title,period,late,sponsors,bank] = copy[locale.slice(0,2)] ?? copy.en;
  const where = {tenantId:ctx.tenantId,status:"OPEN" as const};
  const [open,overdue] = await Promise.all([
    prisma.clubInvoice.aggregate({where,_sum:{amountMinor:true},_count:true}),
    prisma.clubInvoice.count({where:{...where,dueOn:{lt:today()}}}),
  ]);
  const total = new Intl.NumberFormat(locale,{style:"currency",currency:"CHF"}).format((open._sum.amountMinor ?? 0)/100);
  return <div className={s.desk}>
    <Section title={title} visuallyHideTitle>
      <div className={s.actions}>
        <Link prefetch={false} href="/dashboard/finance?work=invoices#finance-work">
          <span>{title} ({open._count}) · {period}</span>
          <strong>{total}</strong>
          {overdue>0 && <b>{overdue} {late}</b>}
        </Link>
        <Link prefetch={false} href="/dashboard/finance?work=invoices#finance-work">{sponsors} ↗</Link>
        <Link prefetch={false} href="/dashboard/finance?work=banking#finance-work">{bank} ↗</Link>
      </div>
    </Section>
  </div>;
}
