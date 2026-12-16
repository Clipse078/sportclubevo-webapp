import Link from "next/link";
import { ArrowUpRight, FilePenLine } from "lucide-react";
import s from "./budgetReview.module.css";

export type DraftSummary = {
  year: string;
  name: string;
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  resultMinor: number;
};

export function DraftOutlook({ draft, currency, locale }: {
  draft: DraftSummary; currency: string; locale: string;
}) {
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const scale = Math.max(1, Math.abs(draft.totalIncomeMinor), Math.abs(draft.totalExpenseMinor));
  return <section className={s.outlook} aria-label="Budgetentwurf">
    <div>
      <h2><FilePenLine size={18} aria-hidden /> Budgetentwurf · {draft.name}</h2>
      <p>{draft.resultMinor < 0 ? "Geplantes Defizit" : draft.resultMinor > 0 ? "Geplanter Überschuss" : "Ausgeglichenes Budget"}</p>
      <strong className={draft.resultMinor < 0 ? s.negative : draft.resultMinor > 0 ? s.positive : undefined}>
        {format.format(draft.resultMinor / 100)} {currency}
      </strong>
      <small>Noch nicht genehmigt</small>
    </div>
    <dl>{[draft.totalIncomeMinor, draft.totalExpenseMinor].map((amount, index) =>
      <div key={index}>
        <dt>{index ? "Ausgaben" : "Einnahmen"}</dt>
        <dd>{format.format(amount / 100)} {currency}</dd>
        {draft.totalIncomeMinor >= 0 && draft.totalExpenseMinor >= 0 &&
          <div aria-hidden className={s.track}><span style={{ width: (100 * amount / scale) + "%" }} /></div>}
      </div>)}</dl>
    <Link href={"/dashboard/finance/budget?yearId=" + encodeURIComponent(draft.year)}>
      Entwurf öffnen <ArrowUpRight aria-hidden size={16} />
    </Link>
  </section>;
}
