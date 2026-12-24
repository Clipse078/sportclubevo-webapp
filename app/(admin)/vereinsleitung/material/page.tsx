import {
  AlertCircle,
  CheckCircle,
  Clock,
  MapPin,
  Package,
  Wrench } from "lucide-react";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import { ArchiveSceIcon, MaterialInventorySceIcon } from "@/components/icons/domain-sce-icon-components";
import { Badge } from "@/components/ui/Badge";
import { PageShell, SectionCard } from "@/components/ui/page";
import { ListPagePattern } from "@/components/ui/patterns";
import { DashboardKpiCard } from "@/components/ui/dashboard/DashboardKpiCard";

// ── Demo-only data — never persisted, never DB-backed ─────────────────────────

type ItemStatus = "Verfügbar" | "Ausgegeben" | "Wartung fällig" | "Niedriger Bestand" | "Defekt";

type InventarItem = {
  id: string;
  name: string;
  category: string;
  qty: number;
  qtyAvailable: number;
  unit: string;
  status: ItemStatus;
  location: string;
  responsible: string;
  lastCheck: string;
  assignedTo?: string;
};

const statusConfig: Record<ItemStatus, { variant: "success" | "info" | "warning" | "danger" | "default"; icon: typeof CheckCircle }> = {
  Verfügbar:          { variant: "success", icon: CheckCircle },
  Ausgegeben:         { variant: "info",    icon: ArchiveSceIcon },
  "Wartung fällig":  { variant: "warning", icon: Wrench },
  "Niedriger Bestand":{ variant: "warning", icon: AlertCircle },
  Defekt:             { variant: "danger",  icon: AlertCircle } };

const INVENTORY: InventarItem[] = [
  {
    id: "i1",
    name: "Matchbälle (Grösse 5)",
    category: "Bälle",
    qty: 24,
    qtyAvailable: 18,
    unit: "Stk",
    status: "Verfügbar",
    location: "Materialraum Im Brüel",
    responsible: "M. Keller",
    lastCheck: "05. Aug 2026" },
  {
    id: "i2",
    name: "Trainingsbälle (Grösse 4)",
    category: "Bälle",
    qty: 16,
    qtyAvailable: 4,
    unit: "Stk",
    status: "Niedriger Bestand",
    location: "Kunstrasen 2",
    responsible: "M. Keller",
    lastCheck: "01. Aug 2026",
    assignedTo: "C-Junioren" },
  {
    id: "i3",
    name: "Überziehleibchen (orange)",
    category: "Kleidung",
    qty: 40,
    qtyAvailable: 38,
    unit: "Stk",
    status: "Verfügbar",
    location: "Materialraum Im Brüel",
    responsible: "A. Müller",
    lastCheck: "10. Aug 2026" },
  {
    id: "i4",
    name: "Markierungshütchen",
    category: "Trainingszubehör",
    qty: 60,
    qtyAvailable: 52,
    unit: "Stk",
    status: "Verfügbar",
    location: "Materialraum Im Brüel",
    responsible: "T. Bauer",
    lastCheck: "10. Aug 2026" },
  {
    id: "i5",
    name: "Mini-Tore (Set à 2)",
    category: "Trainingsgeräte",
    qty: 8,
    qtyAvailable: 6,
    unit: "Sets",
    status: "Ausgegeben",
    location: "Kunstrasen 3",
    responsible: "T. Bauer",
    lastCheck: "08. Aug 2026",
    assignedTo: "E-Junioren" },
  {
    id: "i6",
    name: "Ballpumpen",
    category: "Zubehör",
    qty: 5,
    qtyAvailable: 4,
    unit: "Stk",
    status: "Verfügbar",
    location: "Materialraum Im Brüel",
    responsible: "M. Keller",
    lastCheck: "03. Aug 2026" },
  {
    id: "i7",
    name: "Erste-Hilfe-Koffer",
    category: "Sicherheit",
    qty: 4,
    qtyAvailable: 2,
    unit: "Stk",
    status: "Wartung fällig",
    location: "Stadion",
    responsible: "P. Schneider",
    lastCheck: "15. Jul 2026" },
  {
    id: "i8",
    name: "Schlüssel Materialraum Im Brüel",
    category: "Schlüssel",
    qty: 6,
    qtyAvailable: 4,
    unit: "Stk",
    status: "Ausgegeben",
    location: "Materialraum Im Brüel",
    responsible: "P. Schneider",
    lastCheck: "01. Aug 2026",
    assignedTo: "Vorstand + Trainer" },
  {
    id: "i9",
    name: "Trainerjacken (FCA)",
    category: "Kleidung",
    qty: 10,
    qtyAvailable: 8,
    unit: "Stk",
    status: "Ausgegeben",
    location: "Stadion",
    responsible: "A. Müller",
    lastCheck: "05. Aug 2026",
    assignedTo: "Trainerteam" },
  {
    id: "i10",
    name: "Tornetz (Full-size)",
    category: "Trainingsgeräte",
    qty: 4,
    qtyAvailable: 3,
    unit: "Stk",
    status: "Defekt",
    location: "Stadion",
    responsible: "M. Keller",
    lastCheck: "12. Aug 2026" },
  {
    id: "i11",
    name: "Event-Bestuhlung (Klappstuhl)",
    category: "Turniermaterial",
    qty: 80,
    qtyAvailable: 80,
    unit: "Stk",
    status: "Verfügbar",
    location: "Materialraum Im Brüel",
    responsible: "S. Weber",
    lastCheck: "20. Jun 2026" },
  {
    id: "i12",
    name: "Trainingsbälle (Grösse 3)",
    category: "Bälle",
    qty: 12,
    qtyAvailable: 12,
    unit: "Stk",
    status: "Verfügbar",
    location: "Kunstrasen 2",
    responsible: "T. Bauer",
    lastCheck: "08. Aug 2026" },
];

const CATEGORY_ICONS: Record<string, typeof Package> = {
  Bälle:              Package,
  Kleidung:           ArchiveSceIcon,
  Trainingszubehör:   Package,
  Trainingsgeräte:    Package,
  Zubehör:            Package,
  Sicherheit:         AlertCircle,
  Schlüssel:          MapPin,
  Turniermaterial:    ArchiveSceIcon,
};

function getCategoryIcon(cat: string) {
  return CATEGORY_ICONS[cat] ?? Package;
}

const metricClass = "min-w-0 flex gap-2 p-3 items-start flex-col [overflow-wrap:anywhere] sm:flex-row sm:items-center sm:gap-3 sm:p-4";

export default function MaterialPage() {
  const totalItems = INVENTORY.length;
  const available = INVENTORY.filter((i) => i.status === "Verfügbar").length;
  const needsAttention = INVENTORY.filter((i) =>
    ["Wartung fällig", "Defekt", "Niedriger Bestand"].includes(i.status)
  ).length;
  const assignedOut = INVENTORY.filter((i) => i.status === "Ausgegeben").length;

  const categories = [...new Set(INVENTORY.map((i) => i.category))];

  return (
    <PageShell fullWidth>
      <ListPagePattern
        eyebrow="Vereinsleitung"
        title="Material & Inventar"
        breadcrumbs={[
          { label: "Vereinsleitung", href: "/vereinsleitung" },
          { label: "Material & Inventar" },
        ]}
        headerBadge={<Badge variant="warning">Demo</Badge>}
      >
      <p className="mb-4 text-sm text-[var(--text-2)] [overflow-wrap:anywhere]">
        Demodaten · Diese Ansicht zeigt Beispielbestände. Änderungen sind nicht möglich.
      </p>

      <div className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <DashboardKpiCard
          className={metricClass}
          title="Positionen"
          value={String(totalItems)}
          accent="default"
          icon={<MaterialInventorySceIcon className="h-5 w-5" />}
        />
        <DashboardKpiCard
          className={metricClass}
          title="Verfügbar"
          value={String(available)}
          accent="success"
          icon={<CheckCircle className="h-5 w-5" />}
        />
        <DashboardKpiCard
          className={metricClass}
          title="Ausgegeben"
          value={String(assignedOut)}
          accent="info"
          icon={<ArchiveSceIcon className="h-5 w-5" />}
        />
        <DashboardKpiCard
          className={metricClass}
          title="Zu prüfen"
          value={String(needsAttention)}
          accent="warning"
          icon={<AlertCircle className="h-5 w-5" />}
        />
      </div>

      <h2 className="mb-4 flex flex-wrap items-center gap-2 text-base font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">
        Materialbestand
        <span className="sce-count-badge">{totalItems}</span>
      </h2>

      {/* Main inventory table */}
      <SectionCard noPadding>
        <div role="region" tabIndex={0} aria-label="Materialbestand" className="max-w-full overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
          <table aria-label="Materialbestand" className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)] sm:min-w-[180px]">Artikel</th>
                <th scope="col" className="hidden px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)] sm:table-cell">Kategorie</th>
                <th scope="col" className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)]">Status</th>
                <th scope="col" className="hidden px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)] md:table-cell">Menge</th>
                <th scope="col" className="hidden px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)] lg:table-cell">Standort</th>
                <th scope="col" className="hidden px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)] xl:table-cell">Verantwortlich</th>
                <th scope="col" className="hidden px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.1em] text-[var(--text-2)] xl:table-cell">Letzte Prüfung</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {INVENTORY.map((item) => {
                const cfg = statusConfig[item.status];
                const StatusIcon = cfg.icon;
                const CatIcon = getCategoryIcon(item.category);
                return (
                  <tr key={item.id} className="motion-safe:transition-colors hover:bg-[var(--surface-2)]">
                    <th scope="row" className="px-2 py-3 text-left font-normal [overflow-wrap:anywhere] sm:px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="hidden sm:flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)]">
                          <CatIcon className="h-3.5 w-3.5 text-[var(--text-2)]" />
                        </div>
                        <div>
                          <p className="font-medium text-[var(--foreground)] text-xs leading-tight">{item.name}</p>
                          {item.assignedTo && (
                            <p className="text-xs text-[var(--text-2)] mt-0.5">→ {item.assignedTo}</p>
                          )}
                        </div>
                      </div>
                      <div className="mt-1 space-y-1 text-xs text-[var(--text-2)] sm:pl-10 xl:hidden">
                        <p className="sm:hidden">{item.category}</p>
                        <p className="md:hidden">{item.qtyAvailable} von {item.qty} {item.unit} verfügbar</p>
                        <p className="lg:hidden">{item.location}</p>
                        <details>
                          <summary className="min-h-11 cursor-pointer py-3 font-medium text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
                            Details<span className="sr-only"> zu {item.name}</span>
                          </summary>
                          <p>Verantwortlich · {item.responsible}</p>
                          <p>Letzte Prüfung · {item.lastCheck}</p>
                        </details>
                      </div>
                    </th>
                    <td className="hidden px-4 py-3 text-xs text-[var(--text-2)] sm:table-cell">{item.category}</td>
                    <td className="px-2 py-3 align-top sm:align-middle sm:px-4">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusIcon className={`h-3 w-3 shrink-0 ${
                          cfg.variant === "success" ? "text-[var(--sce-success)]"
                          : cfg.variant === "warning" ? "text-amber-950"
                          : cfg.variant === "danger" ? "text-[var(--sce-danger)]"
                          : "text-[var(--sce-info)]"
                        }`} />
                        <Badge variant={cfg.variant} size="sm">{item.status}</Badge>
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-right text-xs text-[var(--foreground)] md:table-cell">
                      <span className="font-semibold">{item.qtyAvailable}</span>
                      <span className="text-[var(--text-2)]">/{item.qty} {item.unit}</span>
                    </td>
                    <td className="hidden px-4 py-3 lg:table-cell">
                      <span className="flex items-center gap-1 text-xs text-[var(--text-2)]">
                        <ProductDomainSceIcon name="facility" size={12} className="h-3 w-3 shrink-0 text-[var(--text-2)]" />
                        {item.location}
                      </span>
                    </td>
                    <td className="hidden px-4 py-3 text-xs text-[var(--text-2)] xl:table-cell">{item.responsible}</td>
                    <td className="hidden px-4 py-3 xl:table-cell">
                      <span className="flex items-center gap-1 text-xs text-[var(--text-2)]">
                        <Clock className="h-3 w-3 shrink-0" />
                        {item.lastCheck}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 flex flex-wrap [overflow-wrap:anywhere] items-center gap-2">
          <Badge variant="warning" size="sm">In Entwicklung</Badge>
          <p className="text-[0.7rem] text-[var(--text-2)]">Demo-Daten — {INVENTORY.length} Positionen — nicht produktiv</p>
        </div>
      </SectionCard>

      {/* Category overview */}
      <div className="mt-8">
        <h2 className="mb-4 text-sm font-semibold text-[var(--foreground)]">Nach Kategorie</h2>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))] [overflow-wrap:anywhere]">
          {categories.map((cat) => {
            const items = INVENTORY.filter((i) => i.category === cat);
            const CatIcon = getCategoryIcon(cat);
            const hasIssue = items.some((i) =>
              ["Wartung fällig", "Defekt", "Niedriger Bestand"].includes(i.status)
            );
            return (
              <div
                key={cat}
                className={`rounded-xl border px-4 py-3 ${
                  hasIssue
                    ? "border-[var(--sce-warning-light)] bg-[var(--sce-warning-light)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <CatIcon className={`h-4 w-4 ${hasIssue ? "text-amber-950" : "text-[var(--text-2)]"}`} />
                  <p className="text-[0.72rem] font-semibold text-[var(--foreground)]">{cat}</p>
                </div>
                <p className="text-lg font-bold text-[var(--foreground)]">{items.length}</p>
                <p className="text-xs text-[var(--text-2)]">
                  {hasIssue ? "Handlungsbedarf" : "OK"}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Locations */}
      <div className="mt-8">
        <h2 className="mb-4 text-sm font-semibold text-[var(--foreground)]">Standorte</h2>
        <div className="grid grid-cols-1 [overflow-wrap:anywhere] gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {["Materialraum Im Brüel", "Stadion", "Kunstrasen 2", "Kunstrasen 3"].map((loc) => {
            const items = INVENTORY.filter((i) => i.location === loc);
            return (
              <div key={loc} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                <div className="flex items-center gap-2 mb-1">
                  <ProductDomainSceIcon name="facility" size={12} className="h-3.5 w-3.5 text-[var(--text-2)]" />
                  <p className="text-xs font-semibold text-[var(--foreground)]">{loc}</p>
                </div>
                <p className="text-xl font-bold text-[var(--foreground)]">{items.length}</p>
                <p className="text-xs text-[var(--text-2)]">Positionen erfasst</p>
              </div>
            );
          })}
        </div>
      </div>
      </ListPagePattern>
    </PageShell>
  );
}
