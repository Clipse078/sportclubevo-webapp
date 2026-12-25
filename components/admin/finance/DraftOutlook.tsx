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

export function DraftOutlook({ draft, currency, locale, actual, actualLabel, forecastLabel }: {
  actual?: readonly (number | null | undefined)[]; actualLabel?: string;
  draft: DraftSummary; currency: string; locale: string; forecastLabel?: string;
}) {
  const copy = {
    de: ["Budgetentwurf", "Geplantes Defizit", "Geplanter Überschuss", "Ausgeglichenes Budget", "Noch nicht genehmigt", "Einnahmen", "Ausgaben", "Entwurf öffnen", "Eine Prognose zeigt, wann Einnahmen und Ausgaben erwartet werden."],
    en: ["Draft budget", "Planned deficit", "Planned surplus", "Balanced budget", "Awaiting approval", "Income", "Expenses", "Open draft", "A forecast shows when to expect income and expenses."],
    fr: ["Projet de budget", "Déficit prévu", "Excédent prévu", "Budget équilibré", "En attente d’approbation", "Recettes", "Dépenses", "Ouvrir le projet", "Les prévisions indiquent quand les recettes et les dépenses sont attendues."],
    it: ["Bozza di budget", "Disavanzo previsto", "Avanzo previsto", "Budget in pareggio", "In attesa di approvazione", "Entrate", "Uscite", "Apri bozza", "La previsione indica quando sono attese le entrate e le uscite."],
  };
  const [title, deficit, surplus, balanced, status, income, expense, open, next] =
    copy[locale.slice(0, 2) as keyof typeof copy] ?? copy.en;
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const scale = Math.max(1, Math.abs(draft.totalIncomeMinor), Math.abs(draft.totalExpenseMinor));
  return <section className={s.outlook} data-finance-draft aria-label={title}>
    <div>
      <h2><FilePenLine size={18} aria-hidden /> {title} · {draft.name}</h2>
      <p>{draft.resultMinor < 0 ? deficit : draft.resultMinor > 0 ? surplus : balanced}</p>
      <strong className={draft.resultMinor < 0 ? s.negative : draft.resultMinor > 0 ? s.positive : undefined}>
        {format.format(draft.resultMinor / 100)} {currency}
      </strong>
      <small>{status}</small>
    </div>
    <dl>{[draft.totalIncomeMinor, draft.totalExpenseMinor].map((amount, index) =>
      <div key={index}>
        <dt>{index ? expense : income}</dt>
        <dd>{format.format(amount / 100)} {currency}</dd>
        {draft.totalIncomeMinor >= 0 && draft.totalExpenseMinor >= 0 &&
          <div aria-hidden className={s.track}><span style={{ width: (100 * (actual?.[index] != null && amount > 0 ? Math.min(1, Math.max(0, actual[index] / amount)) : amount / scale)) + "%" }} /></div>}
        {actual?.[index] != null && <dd className={s.realized}>
          {actualLabel} · {format.format(actual[index] / 100)} {currency}
          {amount > 0 && <> · {format.format(100 * actual[index] / amount)} %</>}
        </dd>}
      </div>)}</dl>
    <Link href={"/dashboard/finance/budget?yearId=" + encodeURIComponent(draft.year)}>
      {open} <ArrowUpRight aria-hidden size={16} />
    </Link>
    {forecastLabel && <footer className={s.next}>
      <span>{next}</span>
      <Link href={"/dashboard/finance/forecast?yearId=" + encodeURIComponent(draft.year)}>{forecastLabel}</Link>
    </footer>}
  </section>;
}
