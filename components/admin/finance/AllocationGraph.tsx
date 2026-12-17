import type { Distribution } from "@/lib/finance/budget/allocations";
import s from "./budgetReview.module.css";

type GraphProps = {
  rows: Distribution;
  expenses: number;
  money: (value: number) => string;
  locale: string;
};

export function AllocationGraph({ rows, expenses, money, locale }: GraphProps) {
  if (expenses <= 0 || !rows.some((r) => r.amountMinor > 0)) return null;
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const width = (amount: number, total: number) =>
    Math.min(100, (amount / total) * 100) + "%";
  return (
    <section aria-label="Budgetverteilung" className={s.distribution}>
      <div className={s.key}>
        <strong>Anteil an den Ausgaben</strong>
        <span>Teams</span>
        <span>Rest Abteilung</span>
      </div>
      {rows.map((row, i) => {
        if (row.amountMinor <= 0) return null;
        const assigned = row.teams.reduce(
          (sum, t) => sum + Math.max(0, t.amountMinor),
          0,
        );
        const rest = row.amountMinor - assigned;
        const label = row.name || "Abteilung " + (i + 1);
        const header = (
          <>
            <span>{label}</span>
            <b>{money(row.amountMinor)}</b>
            <span aria-hidden="true" className={s.scale}>
              <span
                className={s.fill}
                style={{ width: width(row.amountMinor, expenses) }}
              >
                <span style={{ width: width(assigned, row.amountMinor) }} />
              </span>
            </span>
            <span>{percent.format(row.amountMinor / expenses)}</span>
          </>
        );
        if (!row.teams.length)
          return (
            <div className={s.series} key={i}>
              {header}
            </div>
          );
        return (
          <details key={i} className={s.breakdown}>
            <summary
              className={s.series}
              aria-label={
                label +
                " · " +
                money(row.amountMinor) +
                " · " +
                percent.format(row.amountMinor / expenses) +
                " · Teamanteile"
              }
            >
              {header}
            </summary>
            <div className={s.parts}>
              <strong>Anteil am Abteilungsbudget</strong>
              {row.teams.map((team, j) => (
                <div className={s.series} key={j}>
                  <span>{team.name || "Team " + (j + 1)}</span>
                  <b>{team.amountMinor < 0 ? "—" : money(team.amountMinor)}</b>
                  <span aria-hidden="true" className={s.scale}>
                    <span
                      style={{
                        width: width(
                          Math.max(0, team.amountMinor),
                          row.amountMinor,
                        ),
                      }}
                    />
                  </span>
                  <span>
                    {team.amountMinor < 0
                      ? "—"
                      : percent.format(team.amountMinor / row.amountMinor)}
                  </span>
                </div>
              ))}
              <div className={rest < 0 ? s.negative : undefined}>
                {rest < 0 ? "Überzogen" : "Rest Abteilung"} ·{" "}
                {money(Math.abs(rest))}
              </div>
            </div>
          </details>
        );
      })}
    </section>
  );
}
