"use client";

import { memo, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ImagePlus, UserPlus } from "lucide-react";
import { SponsorMark } from "./SponsorMark";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import styles from "./SponsorDirectory.module.css";
import { SponsorLabelPills } from "./SponsorLabelsField";
import { collectSponsorLabels, sponsorLabelKey, type SponsorLabelColors } from "@/lib/sponsoring/sponsor-labels";

type Sponsor = {
  id: string;
  name: string;
  active: boolean;
  logoUrl: string | null;
  category: string | null;
  labels?: string[];
  contacts: number;
  billing?:string;
};

const EMPTY_COLORS: SponsorLabelColors = {};
const DIRECTORY_PAGE_SIZE = 24;

export function SponsorDirectory({ sponsors, canManage, labelColors = EMPTY_COLORS }: { sponsors: Sponsor[]; canManage: boolean; labelColors?: SponsorLabelColors }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [category, setCategory] = useState("");
  const [label, setLabel] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(DIRECTORY_PAGE_SIZE);
  const labelOptions = useMemo(() => collectSponsorLabels(sponsors), [sponsors]);
  const categories = useMemo(() =>
    [...new Set(sponsors.flatMap(s => s.category ? [s.category] : []))]
      .sort((a, b) => a.localeCompare(b, "de-CH")), [sponsors]);
  const searchIndex = useMemo(() => sponsors.map(s => ({
    name: s.name.toLocaleLowerCase("de-CH"),
    category: s.category?.toLocaleLowerCase("de-CH"),
    labels: (s.labels ?? []).map(sponsorLabelKey),
  })), [sponsors]);
  const search = query.trim().toLocaleLowerCase("de-CH");
  const visible = useMemo(() => sponsors.filter((sponsor, index) =>
    (!category || sponsor.category === category) &&
    (!label || searchIndex[index].labels.includes(label)) &&
    (filter === "all" ||
      (filter === "missing" && sponsor.active && !sponsor.contacts) ||
      (filter === "logo" && sponsor.active && !sponsor.logoUrl) ||
      (filter === "active" && sponsor.active) ||
      (filter === "inactive" && !sponsor.active)) &&
    (!search || searchIndex[index].name.includes(search) || searchIndex[index].category?.includes(search) || searchIndex[index].labels.some(value => value.includes(sponsorLabelKey(search))))
  ), [sponsors, category, label, searchIndex, filter, search]);
  const renderedSponsors = visible.slice(0, visibleLimit);

  const filtersApplied = Boolean(query || category || label || filter !== "active");
  function resetFilters() { setQuery(""); setFilter("active"); setCategory(""); setLabel(""); setVisibleLimit(DIRECTORY_PAGE_SIZE); }

  return <section aria-label="Sponsorenverzeichnis" className={styles.directory}>
    <header>
      <strong aria-live="polite">{visible.length} {visible.length === 1 ? "Sponsor" : "Sponsoren"}</strong>
      <input type="search" aria-label="Name, Kategorie oder Label" placeholder="Name, Kategorie oder Label" value={query} onChange={event => { setQuery(event.target.value); setVisibleLimit(DIRECTORY_PAGE_SIZE); }} />
      {categories.length > 0 && <select aria-label="Kategorie" value={category} onChange={event => { setCategory(event.target.value); setVisibleLimit(DIRECTORY_PAGE_SIZE); }}>
        <option value="">Alle Kategorien</option>
        {categories.map(name => <option key={name} value={name}>{name}</option>)}
      </select>}
      {labelOptions.length > 0 && <select aria-label="Sponsoring-Label filtern" value={label} onChange={event => { setLabel(event.target.value); setVisibleLimit(DIRECTORY_PAGE_SIZE); }}>
        <option value="">Alle Labels</option>
        {labelOptions.map(name => <option key={sponsorLabelKey(name)} value={sponsorLabelKey(name)}>{name}</option>)}
      </select>}
      <select aria-label="Sponsoren filtern" value={filter} onChange={event => { setFilter(event.target.value); setVisibleLimit(DIRECTORY_PAGE_SIZE); }}>
        <option value="active">Aktive Sponsoren</option>
        <option value="inactive">Archiviert</option>
        <option value="all">Alle Sponsoren</option>
        <option value="missing">Aktiv ohne Kontakt</option>
        <option value="logo">Aktiv ohne Logo</option>
      </select>
      {filtersApplied && <button type="button" onClick={resetFilters}>Filter zurücksetzen</button>}
    </header>
    {!visible.length && <div className={styles.empty}>Keine Treffer.{!filtersApplied && " Keine aktiven Sponsoren vorhanden."}</div>}
    <ul>
      {renderedSponsors.map((sponsor, index) => (
        <SponsorRow
          key={sponsor.id}
          sponsor={sponsor}
          labelColors={labelColors}
          canManage={canManage}
          needsLogo={canManage && filter === "logo"}
          lazyLogo={index >= 8}
        />
      ))}
    </ul>
    {visible.length > DIRECTORY_PAGE_SIZE && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-3">
      <span className="text-sm text-[var(--text-2)]" aria-live="polite">{renderedSponsors.length} von {visible.length} Sponsoren angezeigt</span>
      <button type="button" className="fca-button-secondary min-h-11" aria-disabled={renderedSponsors.length === visible.length}
        onClick={() => { if (renderedSponsors.length < visible.length) setVisibleLimit(limit => Math.min(limit + DIRECTORY_PAGE_SIZE, visible.length)); }}>
        {renderedSponsors.length < visible.length ? "Weitere Sponsoren anzeigen" : "Alle Sponsoren angezeigt"}
      </button>
    </footer>}
  </section>;
}

const SponsorRow = memo(function SponsorRow({ sponsor, labelColors, canManage, needsLogo, lazyLogo }: {
  sponsor: Sponsor;
  labelColors: SponsorLabelColors;
  canManage: boolean;
  needsLogo: boolean;
  lazyLogo: boolean;
}) {
  const href = "/dashboard/sponsoring/" + encodeURIComponent(sponsor.id);

  const needsContact = !needsLogo && canManage && sponsor.active && !sponsor.contacts;
  return <li>
    <Link className={styles.profile} href={href} prefetch={false}>
      <SponsorMark logoUrl={sponsor.logoUrl} name={sponsor.name} compact loading={lazyLogo ? "lazy" : undefined} />
      <span className={styles.identity}>
        <strong>{sponsor.name}</strong>
        {sponsor.labels?.length ? <SponsorLabelPills labels={sponsor.labels} colors={labelColors} /> : null}
        {sponsor.billing && <span>{sponsor.billing}</span>}
        {(sponsor.category || !needsContact) && <span>
          {sponsor.category}
          {sponsor.category && !needsContact && " · "}
          {!needsContact && (sponsor.contacts === 0 ? "Kein aktiver Kontakt" : sponsor.contacts === 1 ? "1 aktiver Kontakt" : sponsor.contacts + " aktive Kontakte")}
        </span>}
      </span>
      <AdminStatusPill tone={sponsor.active ? "success" : "muted"} label={sponsor.active ? "Aktiv" : "Archiviert"} />
      <ChevronRight size={16} aria-hidden />
    </Link>
    {needsLogo && <Link className={styles.add} href={href+"#sponsor-logo"} prefetch={false} aria-label={"Logo hinzufügen für "+sponsor.name}>
      <span className="sce-premium-icon-tile" aria-hidden="true"><ImagePlus size={16} /></span> Logo hinzufügen
    </Link>}
    {needsContact && <Link className={styles.add} href={href+"#neuer-kontakt"} prefetch={false} aria-label={"Kontakt hinzufügen für "+sponsor.name}>
      <span className="sce-premium-icon-tile" aria-hidden="true"><UserPlus size={16} /></span> Kontakt hinzufügen
    </Link>}
  </li>
});
