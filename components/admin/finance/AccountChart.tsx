"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChartBar, ArrowUpRight, ChevronDown } from "lucide-react";
import type {
  SerializedFinanceManagementPnlReadModel,
  SerializedManagementPnlTreeNode,
} from "@/lib/finance/presentation/serialize-management-pnl-read-model";
import { formatFinanceManagementMoneyMinor } from "@/lib/finance/presentation/finance-money-presentation";
import s from "./explore.module.css";

type RecordLine = {
  id: string;
  name: string;
  income: boolean;
  context?: string;
  value: number | null;
  reference?: number | null;
};
const RANK_PAGE_SIZE = 25;

type ChartProps = {
  rows: RecordLine[];
  locale: string;
  currency: string | null;
  scope: string;
  kind: "structure" | "reports" | "budget" | "actuals" | "forecast";
  open?: (id: string) => void;
  reference?: string;
};
export function AccountChart({
  rows,
  locale,
  currency,
  scope,
  kind,
  open,
  reference,
}: ChartProps) {
  const t = useTranslations("Finance.explore");
  const [side, setSide] = useState<boolean | null>(null);
  const [selected, select] = useState("");
  const [all, expand] = useState(false);
  const [page, setPage] = useState(0);
  const [difference, compare] = useState(false);
  const hasComparison =
    !!reference && rows.some((r) => r.reference != null && r.value != null);
  const useDelta = difference && hasComparison;
  const { available, income, sorted, total, sideCount } = useMemo(() => {
    const numeric = rows.flatMap((r) => {
      if (r.value === null) return [];
      if (useDelta && r.reference == null) return [];
      return [
        {
          ...r,
          value: r.value,
          metric: useDelta ? r.value - r.reference! : r.value,
        },
      ];
    });
    const available = [true, false].filter((v) =>
      numeric.some((r) => r.income === v),
    );
    const income =
      side !== null && available.includes(side) ? side : available[0];
    const sorted = numeric
      .filter((r) => r.income === income)
      .sort((a, b) => Math.abs(b.metric) - Math.abs(a.metric));
    return {
      available, income, sorted,
      total: sorted.reduce((sum, row) => sum + row.metric, 0),
      sideCount: useDelta ? rows.filter(row => row.income === income).length : sorted.length,
    };
  }, [rows, side, useDelta]);

  const pages = Math.ceil(sorted.length / RANK_PAGE_SIZE);
  const current = all ? Math.max(0, Math.min(page, pages - 1)) : 0;
  const start = current * RANK_PAGE_SIZE;
  const visible = sorted.slice(start, start + (all ? RANK_PAGE_SIZE : 4));
  const item = visible.find((r) => r.id === selected) ?? visible[0];
  if (!item || (!currency && kind !== "structure")) return null;
  const fmt = (n: number) =>
    currency
      ? formatFinanceManagementMoneyMinor(n, currency, locale)
      : String(n);
  const max = Math.max(1, Math.abs(sorted[0].metric));
  return (
    <section className={s.explorer} aria-label={t(kind)}>
      <header>
        <h2>
          <ChartBar size={18} aria-hidden />
          {t(kind)}
        </h2>
        <div className={s.tools}>
          {hasComparison && (
            <button
              type="button"
              aria-pressed={useDelta}
              onClick={() => { setPage(0); compare(!useDelta); }}
            >
              {t("delta")}
            </button>
          )}
          <div className={s.switcher}>
            {available.map((v) => (
              <button
                type="button"
                key={String(v)}
                aria-pressed={income === v}
                onClick={() => {
                  setPage(0);
                  setSide(v);
                  expand(false);
                }}
              >
                {t(v ? "income" : "expense")}
              </button>
            ))}
          </div>
        </div>
      </header>
      <div className={s.body}>
        <div className={s.info} aria-live="polite">
          <small>
            {scope} ·{" "}
            {useDelta
              ? t("delta") + " · " + t(income ? "income" : "expense")
              : t(income ? "income" : "expense")}
          </small>
          <strong>{fmt(total)}</strong>
          <small>{t("count", { n: sorted.length })}{useDelta && sorted.length < sideCount ? " / "+sideCount : ""}</small>
          <div className={s.chosen}>
            <b>{item.name}</b>
            {item.context && <small>{item.context}</small>}
            <span>
              {fmt(item.value)}
              {reference && item.reference != null && (
                <small>
                  {reference} · {fmt(item.reference)}
                </small>
              )}
            </span>
            {open && (
              <button type="button" onClick={() => open(item.id)}>
                {t("details")}
                <ArrowUpRight size={15} aria-hidden />
              </button>
            )}
          </div>
        </div>
        <div className="min-w-0">
          {all && pages > 1 && (
            <select
              aria-label={t("range")}
              className="mb-2 min-h-11 max-w-full rounded-xl border bg-white px-3 text-sm"
              value={current}
              onChange={event => setPage(Number(event.target.value))}
            >
              {Array.from({ length: pages }, (_, index) => (
                <option key={index} value={index}>
                  {index * RANK_PAGE_SIZE + 1}–{Math.min((index + 1) * RANK_PAGE_SIZE, sorted.length)} / {sorted.length}
                </option>
              ))}
            </select>
          )}
          <div key={current} className={s.ranking}>
            {visible.map((r) => (
              <button
                type="button"
                key={r.id}
                aria-pressed={r.id === item.id}
                onClick={() => select(r.id)}
              >
                <span>{r.name}</span>
                <b>{useDelta && r.metric>0 ? "+" : ""}{fmt(r.metric)}</b>
                <i data-delta={useDelta} aria-hidden>
                  <i
                    style={{
                      width: (Math.abs(r.metric) / max) * (useDelta ? 50 : 100) + "%",
                      marginLeft: useDelta ? (50 + Math.min(0,r.metric / max) * 50) + "%" : undefined,
                      background: (useDelta ? r.metric >= 0 === income : income)
                        ? "linear-gradient(90deg,#146958,#3c9e87)"
                        : "linear-gradient(90deg,#ad4b1d,#e39558)",
                    }}
                  />
                </i>
              </button>
            ))}
          </div>
        </div>
      </div>
      {sorted.length > 4 && (
        <button
          type="button"
          className={s.more}
          aria-expanded={all}
          onClick={() => { setPage(0); expand(!all); }}
        >
          {all ? t("less") : t(pages > 1 ? "browse" : "all", { n: sorted.length })}
          <ChevronDown size={15} aria-hidden />
        </button>
      )}
    </section>
  );
}
export function ReportChart({
  model,
  locale,
  open,
}: {
  model: SerializedFinanceManagementPnlReadModel;
  locale: string;
  open: (id: string) => void;
}) {
  const t = useTranslations("Finance.explore");
  const hub = useTranslations("Finance.financeHub");
  const keys = (
    ["currentForecast", "approvedBudget", "actual"] as const
  ).filter(
    (k) => model.sourceVisibility[k] && model[k].availability === "AVAILABLE",
  );
  const [choice, choose] = useState<(typeof keys)[number]>("currentForecast");
  const key = keys.includes(choice) ? choice : keys[0];
  if (!key) return null;
  const rows: RecordLine[] = [];
  function walk(nodes: SerializedManagementPnlTreeNode[], path: string) {
    for (const n of nodes) {
      if (n.kind === "unassigned_residual") walk(n.accounts,hub("unassigned"));
      if (n.kind === "reporting_group")
        walk(n.children, [path, n.name].filter(Boolean).join(" / "));
      if (n.kind === "account" && n[key].availability === "AVAILABLE")
        rows.push({
          id: n.accountId,
          name: n.name,
          income: n.canonicalSemantic === "INCOME",
          context: path,
          value: n[key].amountMinor,
          reference:
            key === "currentForecast" &&
            keys.includes("approvedBudget") &&
            n.approvedBudget.availability === "AVAILABLE"
              ? n.approvedBudget.amountMinor
              : null,
        });
    }
  }
  walk(model.incomeSection.nodes, "");
  walk(model.expenseSection.nodes, "");
  return (
    <div className={s.report}>
      {keys.length > 1 && (
        <div className={s.switcher}>
          {keys.map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={key === k}
              onClick={() => choose(k)}
            >
              {t(k)}
            </button>
          ))}
        </div>
      )}
      <AccountChart
        kind="reports"
        key={key}
        rows={rows}
        currency={model.baseCurrency}
        locale={locale}
        scope={
          t(key) +
          " · " +
          (key === "actual" && model.actualCutoffDate
            ? model.actualCutoffDate
            : model.financeYearName)
        }
        reference={t("approvedBudget")}
        open={open}
      />
    </div>
  );
}
