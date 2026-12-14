import Link from "@/components/sce/navigation/IntentLink";
import { VEREINSLEITUNG_PANEL_CLASS } from "@/components/admin/vereinsleitung/vereinsleitungSurfaceStyles";


export type KpiItem = {
  label: string;
  value: string | number;
  delta?: string | null;
  note: string;
  trend: "up" | "down" | "neutral" | "alert";
  href?: string;
};

type VereinsleitungKpiCardProps = {
  items?: KpiItem[];
};

export default function VereinsleitungKpiCard({ items = [] }: VereinsleitungKpiCardProps) {
  if (!items.length) return null;
  return (
    <section aria-label="Operative Kennzahlen" className={VEREINSLEITUNG_PANEL_CLASS}>
      <div className="grid gap-2 sm:grid-cols-3">
        {items.map(item => {
          const content = (
            <>
              <span className="min-w-0 text-sm font-medium">{item.label}</span>
              <span className={item.trend === "alert" ? "text-xl font-bold text-amber-800" : "text-xl font-bold"}>
                {item.value}
              </span>
            </>
          );
          const row = "flex items-center justify-between gap-2 rounded-xl px-3 py-2";
          return item.href ? (
            <Link key={item.label} href={item.href} title={item.note}
              className={row + " hover:bg-[var(--surface-2)] focus-visible:outline-2"}>
              {content}
            </Link>
          ) : <div key={item.label} className={row}>{content}</div>;
        })}
      </div>
    </section>
  );
}
