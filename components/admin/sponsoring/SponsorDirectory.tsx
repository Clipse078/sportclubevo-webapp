"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, ImagePlus, UserPlus } from "lucide-react";
import { ClubLogo } from "@/components/admin/club-directory/ClubLogo";
import AdminStatusPill from "@/components/admin/shared/AdminStatusPill";
import styles from "./SponsorDirectory.module.css";

type Sponsor = {
  id: string;
  name: string;
  active: boolean;
  logoUrl: string | null;
  category: string | null;
  contacts: number;
};

export function SponsorDirectory({ sponsors, canManage }: { sponsors: Sponsor[]; canManage: boolean }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [category, setCategory] = useState("");
  const categories = [...new Set(sponsors.flatMap(s => s.category ? [s.category] : []))]
    .sort((a, b) => a.localeCompare(b, "de-CH"));
  const search = query.trim().toLocaleLowerCase("de-CH");
  const visible = sponsors.filter(sponsor =>
    (!category || sponsor.category === category) &&
    (filter === "all" ||
      (filter === "missing" && sponsor.active && !sponsor.contacts) ||
      (filter === "logo" && sponsor.active && !sponsor.logoUrl) ||
      (filter === "active" && sponsor.active) ||
      (filter === "inactive" && !sponsor.active)) &&
    [sponsor.name, sponsor.category].some(value => value?.toLocaleLowerCase("de-CH").includes(search))
  );

  return <section aria-label="Sponsorenverzeichnis" className={styles.directory}>
    <header>
      <strong aria-live="polite">{visible.length} {visible.length === 1 ? "Sponsor" : "Sponsoren"}</strong>
      <input type="search" aria-label="Name oder Kategorie" placeholder="Name oder Kategorie" value={query} onChange={event => setQuery(event.target.value)} />
      {categories.length > 0 && <select aria-label="Kategorie" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">Alle Kategorien</option>
        {categories.map(name => <option key={name} value={name}>{name}</option>)}
      </select>}
      <select aria-label="Sponsoren filtern" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">Alle Sponsoren</option>
        <option value="active">Aktiv</option>
        <option value="missing">Aktiv ohne Kontakt</option>
        <option value="logo">Aktiv ohne Logo</option>
        <option value="inactive">Inaktiv</option>
      </select>
    </header>
    {!visible.length && <div className={styles.empty}>Keine Treffer. <button type="button" onClick={() => {setQuery(""); setFilter("all"); setCategory("");}}>Filter zurücksetzen</button></div>}
    <ul>
      {visible.map(sponsor => {
        const href = "/dashboard/sponsoring/" + encodeURIComponent(sponsor.id);
        const needsLogo = canManage && filter === "logo";
        const needsContact = !needsLogo && canManage && sponsor.active && !sponsor.contacts;
        return <li key={sponsor.id}>
          <Link className={styles.profile} href={href} prefetch={false}>
            <ClubLogo logoUrl={sponsor.logoUrl} name={sponsor.name} size="lg" decorative />
            <span className={styles.identity}>
              <strong>{sponsor.name}</strong>
              {(sponsor.category || !needsContact) && <span>
                {sponsor.category}
                {sponsor.category && !needsContact && " · "}
                {!needsContact && (sponsor.contacts === 0 ? "Kein aktiver Kontakt" : sponsor.contacts === 1 ? "1 aktiver Kontakt" : sponsor.contacts + " aktive Kontakte")}
              </span>}
            </span>
            <AdminStatusPill tone={sponsor.active ? "success" : "muted"} label={sponsor.active ? "Aktiv" : "Inaktiv"} />
            <ChevronRight size={16} aria-hidden />
          </Link>
          {needsLogo && <Link className={styles.add} href={href+"#sponsor-logo"} prefetch={false} aria-label={"Logo hinzufügen für "+sponsor.name}>
            <ImagePlus size={16} aria-hidden /> Logo hinzufügen
          </Link>}
          {needsContact && <Link className={styles.add} href={href+"#neuer-kontakt"} prefetch={false} aria-label={"Kontakt hinzufügen für "+sponsor.name}>
            <UserPlus size={16} aria-hidden /> Kontakt hinzufügen
          </Link>}
        </li>
      })}
    </ul>
  </section>;
}
