"use client";
import {useSeason} from "./SeasonProvider";
import {seasonSlice} from "@/lib/finance/finance-season";
import { FinancePeriod } from "./FinancePeriod";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChartColumnIncreasing, ChartPie, ChevronDown } from "lucide-react";
import { trendWindow, type Trends } from "@/lib/finance/reporting/overview-trends";
import type { FinanceForecastTimingVisualModel } from "@/lib/finance/forecast/finance-forecast-timing-visual-types";
import { formatFinanceManagementMoneyMinor } from "@/lib/finance/presentation/finance-money-presentation";
import s from "./trends.module.css";

type Props = {
  data: Trends;
  currency: string;
  locale: string;
  year: string;
  cutoff: string | null;
};
const palette = ["#187765", "#c0602c", "#52698a", "#c38a39", "#786095"];
const dot = (i: number) => palette[i % palette.length];
const months = (locale: string, key: string, short = false) =>
  new Intl.DateTimeFormat(locale, {
    month: short ? "short" : "long",
    year: short ? undefined : "numeric",
    timeZone: "UTC",
  }).format(new Date(key + "-01T00:00:00Z"));

export function changeTone(delta:number,expense:boolean) {
  return !delta ? undefined : (delta>0)!==expense ? "gain" : "loss";
}

export function FinanceTrends({ data, currency, locale, year, cutoff }: Props) {
  const t = useTranslations("Finance.overview.charts");
  const [choice, pick] = useState("");
  const [income, change] = useState(data.rows.some(r=>r.income));
  const money = (n: number) =>
    formatFinanceManagementMoneyMinor(n, currency, locale);
  const [range, setRange] = useState<string[]|null>(null);
  const keys = data.series.map(x=>x.key);
  const first = keys[0], last = keys.at(-1) ?? "";
  const season=seasonSlice(keys,useSeason());
  const start = range ? (keys.includes(range[0]) ? range[0] : first) : season?.start??first;
  const end = range ? (keys.includes(range[1]) && range[1]>=start ? range[1] : last) : season?.end??last;
  const update = (a:string,b:string) => { setRange([a,b]); pick(""); };
  const { series, rows } = trendWindow(data,start,end);
  const values = series.flatMap(x=>x.current ?? []);
  const result = values.reduce((sum,x)=>sum+x.resultMinor,0);
  const label = (key:string)=>months(locale,key,true)+" "+key.slice(0,4);
  const words = ({
    de:["Von","Bis","Alle","Zeitraum"], fr:["De","À","Tout","Période"],
    it:["Da","A","Tutto","Periodo"], en:["From","To","All","Period"],
  } as Record<string,string[]>)[locale.slice(0,2)] ?? ["From","To","All","Period"];
  const selected = series.find((x) => x.key === choice) ?? [...series].reverse().find(x=>x.current) ?? series.at(-1);
  const amounts = series.flatMap(({ current }) =>
    current ? [current.incomeMinor, current.expenseMinor] : [],
  );
  const min = Math.min(0, ...amounts),
    max = Math.max(0, ...amounts),
    span = max - min || 1;
  const groups = new Map<string, typeof rows>();
  for (const row of rows.filter((x) => x.income === income)) {
    const items = groups.get(row.groupId) ?? [];
    items.push(row);
    groups.set(row.groupId, items);
  }
  const categories = Array.from(groups.values(), (items) => ({
    items,
    actual: items.reduce((n, x) => n + x.actual, 0),
    budget:
      items.some(x=>x.budget === null)
        ? null
        : items.reduce((n, x) => n + (x.budget ?? 0), 0),
  })).sort((a, b) => b.actual - a.actual);
  const total = categories.reduce((n, x) => n + x.actual, 0);
  const share = total > 0 && categories.every((x) => x.actual >= 0);
  const percent = (v: number) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 1,
    }).format(v);
  const hasPlan = !income && categories.some((x) => x.budget !== null);
  const detail = (n: number, b: number | null) =>
    hasPlan && b !== null
      ? b > 0
        ? percent(n / b) + " · " + money(b)
        : t("noPlan")
      : share
        ? percent(n / total)
        : "";
  if (!selected && !rows.length) return null;
  return (
    <div className={s.charts}>
      {keys.length>1 && <div className={s.period} role="group" aria-label={words[3]}>
        <FinancePeriod {...{keys,start,end,locale,cutoff,update}}/>
        <div className={s.net} aria-live="polite"><small>{t("net")} · {words[3]}</small>
          <strong data-loss={result<0} key={start+end}>{values.length?money(result):"—"}</strong>
        </div>
      </div>}
      {selected && (
        <section className={s.panel}>
          <header>
            <h2>
              <ChartColumnIncreasing size={18} aria-hidden />
              {t("trend")}
            </h2>
            <small>{year} · {currency}</small>
          </header>
          <div className={s.key}>
            <span>{t("income")}</span>
            <span>{t("expenses")}</span>
            {cutoff && end===cutoff.slice(0,7) && (
              <small>
                {t("through")}{" "}
                {new Date(cutoff + "T00:00:00Z").toLocaleDateString(locale, {
                  timeZone: "UTC",
                })}
              </small>
            )}
          </div>
          <div className={s.chartBody}>
            <div className={s.axis} aria-hidden>
              {max !== min &&
                [max, Math.round((max + min) / 2), min].map((v, i) => (
                  <span key={i}>{money(v).replace(currency, "").trim()}</span>
                ))}
            </div>
            <div
              className={s.scroller}
              ref={(node) => {
                if (node && !choice) node.scrollLeft = node.scrollWidth;
              }}
            >
              <div
                className={s.columns}
                style={{ minWidth: series.length * 36 }}
              >
                {series.map(({ key, current }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === selected.key}
                    aria-label={months(locale, key)}
                    title={
                      current
                        ? [
                            months(locale, key),
                            t("income") + " " + money(current.incomeMinor),
                            t("expenses") + " " + money(current.expenseMinor),
                          ].join(" · ")
                        : t("missing")
                    }
                    onClick={() => pick(key)}
                  >
                    <span
                      className={s.bars}
                      style={
                        {
                          "--axis": (-min / span) * 100 + "%",
                        } as React.CSSProperties
                      }
                    >
                      {current ? (
                        [current.incomeMinor, current.expenseMinor].map(
                          (n, i) => (
                            <i
                              key={i}
                              style={{
                                bottom:
                                  (100 * (Math.min(0, n) - min)) / span + "%",
                                height: (100 * Math.abs(n)) / span + "%",
                              }}
                            />
                          ),
                        )
                      ) : (
                        <em>–</em>
                      )}
                    </span>
                    {months(locale, key, true).replace(".", "")}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className={s.readout} aria-live="polite">
            <strong key={selected.key}>{months(locale, selected.key)}</strong>
            {!selected.current && <small>{t("missing")}</small>}
            {(["incomeMinor", "expenseMinor", "resultMinor"] as const).map(
              (key, i) => (
                <div key={key}>
                  <small>{[t("income"), t("expenses"), t("net")][i]}</small>
                  <b data-change={selected.current && selected.current[key]<0 ? "loss" : undefined}>{selected.current ? money(selected.current[key]) : "–"}</b>
                  {selected.current && selected.previous && (
                    <small data-change={changeTone(selected.current[key]-selected.previous[key],key==="expenseMinor")}>Δ {selected.current[key] > selected.previous[key] ? "+" : ""}
                      {money(selected.current[key]-selected.previous[key])}</small>
                  )}
                  {selected.previous && (
                    <small data-change={selected.previous[key]<0 ? "loss" : undefined}>
                      {t("prior")} {money(selected.previous[key])}
                    </small>
                  )}
                </div>
              ),
            )}
          </div>
        </section>
      )}
      {data.rows.length > 0 && (
        <section className={s.panel}>
          <header>
            <h2>
              <ChartPie size={18} aria-hidden />
              {t("groups")}
            </h2>
            {start&&<small>{label(start)}{start!==end?" – "+label(end):""}</small>}
          </header>
          <div className={s.toggle}>
            {[true, false].map((v) => (
              <button
                type="button"
                key={String(v)}
                aria-pressed={income === v}
                onClick={() => change(v)}
              >
                {v ? t("income") : t("expenses")}
              </button>
            ))}
          </div>
          <div className={s.total} aria-live="polite" key={start+end+income}>
            <small>{t("actual")}</small>
            <strong>{categories.length ? money(total) : "—"}</strong>
          </div>
          {share && !hasPlan && (
            <div className={s.strip} aria-hidden>
              {categories.map(({ items, actual }, i) => (
                <span
                  key={items[0].groupId}
                  style={{
                    width: (100 * actual) / total + "%",
                    background: dot(i),
                  }}
                />
              ))}
            </div>
          )}
          {hasPlan && <small>{t("usage")}</small>}
          {!categories.length && <small>{t("missing")}</small>}
          <div className={s.list}>
            {categories.map(({ items, actual, budget }, i) => (
              <details key={items[0].groupId + String(income)}>
                <summary>
                  <i style={{ background: dot(i) }} />
                  <span>{items[0].group}</span>
                  <span>
                    {money(actual)}
                    <small>{detail(actual, budget)}</small>
                  </span>
                  <ChevronDown size={14} aria-hidden />
                  {hasPlan && budget !== null && budget > 0 && (
                    <span className={s.usage}>
                      <i
                        style={{
                          width:
                            Math.min(
                              100,
                              Math.max(0, (100 * actual) / budget),
                            ) + "%",
                          background: actual > budget ? "#ae4938" : dot(i),
                        }}
                      />
                    </span>
                  )}
                </summary>
                {items.map((x) => (
                  <div key={x.id}>
                    <span>{x.name}</span>
                    <span>
                      {money(x.actual)}
                      <small>{detail(x.actual, x.budget)}</small>
                    </span>
                  </div>
                ))}
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function ScheduledBars({
  visual,
  currency,
  locale,
}: {
  visual: FinanceForecastTimingVisualModel;
  currency: string;
  locale: string;
}) {
  const t = useTranslations("Finance.overview.charts");
  const monthly = new Map<string, [number, number]>();
  if (visual.isOverallocated) return null;
  for (const marker of visual.markers) {
    const key = marker.interval.startDateIso.slice(0, 7);
    if (
      marker.temporalPositionAtCutoff !== "FUTURE_TIMED" ||
      marker.interval.endDateIso.slice(0, 7) !== key
    )
      continue;
    const pair = monthly.get(key) ?? [0, 0];
    pair[marker.accountType === "INCOME" ? 0 : 1] += marker.expectedAmountMinor;
    monthly.set(key, pair);
  }
  const lines = [...monthly].sort(([a], [b]) => a.localeCompare(b));
  if (!lines.length) return null;
  const peak = Math.max(1, ...lines.flatMap(([, pair]) => pair));
  return (
    <details className={s.scheduled}>
      <summary>
        {t("planned")}
        <ChevronDown size={16} aria-hidden />
      </summary>
      <small>{t("limited")}</small>
      {lines.map(([key, pair]) => (
        <div key={key}>
          <strong>{months(locale, key)}</strong>
          {pair.map((n, i) => (
            <div key={i}>
              {i ? t("expenses") : t("income")} ·{" "}
              {formatFinanceManagementMoneyMinor(n, currency, locale)}
              <i
                style={{ width: (n * 100) / peak + "%", background: dot(i) }}
              />
            </div>
          ))}
        </div>
      ))}
    </details>
  );
}
