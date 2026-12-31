"use client";
import {useSeason} from "./SeasonProvider";
import {seasonSlice} from "@/lib/finance/finance-season";
import { FinancePeriod } from "./FinancePeriod";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChartColumnIncreasing, ChartPie, ChevronDown } from "lucide-react";
import { trendWindow, type Trends } from "@/lib/finance/reporting/overview-trends";

import { formatFinanceManagementMoneyMinor } from "@/lib/finance/presentation/finance-money-presentation";
import s from "./trends.module.css";
import periodStyles from "./financePeriod.module.css";

type Props = {
  data: Trends;
  currency: string;
  locale: string;
  year: string;
  cutoff: string | null;
};
const palette = ["#187765", "#c0602c", "#52698a", "#c38a39", "#786095"];
const dot = (i: number) => palette[i % palette.length];


export function changeTone(delta:number,expense:boolean) {
  return !delta ? undefined : (delta>0)!==expense ? "gain" : "loss";
}

export function FinanceTrends({ data, currency, locale, year, cutoff }: Props) {
  const t = useTranslations("Finance.overview.charts");
  const [choice, pick] = useState("");
  const [income, change] = useState(data.rows.some(r=>r.income));
  const money = (n: number) =>
    formatFinanceManagementMoneyMinor(n, currency, locale);
  const [lines,setLines] = useState(true);
  const [range, setRange] = useState<string[]|null>(null);
  const keys = data.series.map(x=>x.key);
  const first = keys[0], last = keys.at(-1) ?? "";
  const season=seasonSlice(keys,useSeason());
  const start = range ? (keys.includes(range[0]) ? range[0] : first) : season?.start??first;
  const end = range ? (keys.includes(range[1]) && range[1]>=start ? range[1] : last) : season?.end??last;
  const update = (a:string,b:string) => { setRange(a===season?.start && b===season?.end ? null : [a,b]); pick(""); };
  const { series, rows } = useMemo(() => trendWindow(data, start, end), [data, start, end]);
  const months = useMemo(() => {
    const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
    const full = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
    return (key: string, compact = false) =>
      (compact ? short : full).format(new Date(key + "-01T00:00:00Z"));
  }, [locale]);
  const values = series.flatMap(x=>x.current ?? []);
  const result = values.reduce((sum,x)=>sum+x.resultMinor,0);
  const label = (key:string)=>months(key,true)+" "+key.slice(0,4);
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
  const showLines = lines && series.length > 1 && max !== min;
  const chartNames = ({
    de:["Linien","Säulen"], fr:["Lignes","Colonnes"], it:["Linee","Colonne"], en:["Lines","Columns"],
  } as Record<string,string[]>)[locale.slice(0,2)] ?? ["Lines","Columns"];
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
  const percent = useMemo(() =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 1,
    }).format, [locale]);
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
      {keys.length>1 && <div className={periodStyles.period} role="group" aria-label={words[3]}>
        <FinancePeriod {...{keys,start,end,locale,cutoff,update}}/>
        <div className={periodStyles.net} aria-live="polite"><small>{t("net")} · {words[3]}</small>
          <strong data-change={changeTone(result,false)} key={start+end}>{values.length?money(result):"—"}</strong>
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
            {series.length > 1 && max !== min && <div className={s.switcher}>
              {chartNames.map((name,i)=><button type="button" key={name} aria-pressed={lines===(i===0)} onClick={()=>setLines(i===0)}>{name}</button>)}
            </div>}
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
                className={s.columns} data-lines={showLines}
                style={{ minWidth: series.length * 36 }}
              >
                {showLines && <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className={s.curves}>
                  {(["incomeMinor","expenseMinor"] as const).map((field,j)=>
                    <path key={field} d={series.map(({current},i)=>current
                      ? ((i && series[i-1].current) ? "L" : "M") + (100*(i+.5)/series.length) + " " + (100*(max-current[field])/span)
                      : "").join(" ")} fill="none" stroke={j ? "#b75721" : "#136f60"} strokeDasharray={j?"6 4":undefined} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
                  )}
                </svg>}
                {series.map(({ key, current }) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === selected.key}
                    aria-label={months(key)}
                    title={
                      current
                        ? [
                            months(key),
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
                                  (100 * ((showLines ? n : Math.min(0, n)) - min)) / span + "%",
                                height: (100 * Math.abs(n)) / span + "%",
                              }}
                            />
                          ),
                        )
                      ) : (
                        <em>–</em>
                      )}
                    </span>
                    {months(key, true).replace(".", "")}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className={s.readout} aria-live="polite">
            <strong key={selected.key}>{months(selected.key)}</strong>
            {!selected.current && <small>{t("missing")}</small>}
            {(["incomeMinor", "expenseMinor", "resultMinor"] as const).map(
              (key, i) => (
                <div key={key}>
                  <small>{[t("income"), t("expenses"), t("net")][i]}</small>
                  <b data-change={changeTone(selected.current?.[key] ?? 0,false)}>{selected.current ? money(selected.current[key]) : "–"}</b>
                  {selected.current && selected.previous && (
                    <small data-change={changeTone(selected.current[key]-selected.previous[key],false)}>Δ {selected.current[key] > selected.previous[key] ? "+" : ""}
                      {money(selected.current[key]-selected.previous[key])}</small>
                  )}
                  {selected.previous && (
                    <small data-change={changeTone(selected.previous[key],false)}>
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
