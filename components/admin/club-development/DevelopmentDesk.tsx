"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Compass, Goal, ListChecks, Layers3, CalendarRange, LayoutDashboard } from "lucide-react";
import styles from "./DevelopmentDesk.module.css";

const areas = {
  uebersicht: ["Übersicht", LayoutDashboard],
  strategie: ["Strategien", Compass],
  ziele: ["Ziele", Goal],
  aufgaben: ["Aufgaben", ListChecks],
  vorhaben: ["Backlog", Layers3],
  umsetzungsphasen: ["Umsetzungsphasen", CalendarRange],
} as const;

export type Area = keyof typeof areas;
export type Section = { id: Area; detail: string; content: ReactNode };

function Panel({ section, expanded, onToggle }: {
  section: Section;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [visited, setVisited] = useState(expanded);
  useEffect(() => { if (expanded) setVisited(true); }, [expanded]);
  const { id, detail, content } = section;
  const [label, Icon] = areas[id];
  return (
    <section className={styles.panel} aria-labelledby={"title-" + id} data-open={expanded}>
      <h2>
        <button className={styles.toggle} type="button" id={"title-" + id}
          aria-expanded={expanded} aria-controls={"body-" + id} onClick={onToggle}>
          <span className={styles.icon}><Icon size={20} aria-hidden /></span>
          <span className={styles.label}>{label}</span>
          <span className={styles.detail}>{detail}</span>
          <ChevronDown className={styles.arrow} size={18} aria-hidden />
        </button>
      </h2>
      <div id={"body-" + id} className={styles.content} hidden={!expanded}>
        {(visited || expanded) && content}
      </div>
    </section>
  );
}

export default function DevelopmentDesk({ sections, initial, focusKey }: { focusKey?: string; sections: Section[]; initial?: string }) {
  const first = sections.find(s => s.id === initial)?.id;
  const [active, setActive] = useState(first ?? sections.find(s=>s.id==="strategie")?.id ?? sections[0]?.id);
  const [opened, setOpened] = useState<Set<Area>>(() => new Set(
    first ? [first] : sections.some(s => s.id === "ziele") ? ["strategie", "ziele"] : sections.slice(0,1).map(s => s.id)
  ));
  const root = useRef<HTMLDivElement>(null);
  function jump(id: Area) {
    setOpened(previous => new Set(previous).add(id));
    setActive(id);
    requestAnimationFrame(() => {
      const target = root.current?.querySelector<HTMLButtonElement>("#title-" + id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({block: "start"});
      const link = root.current?.querySelector<HTMLButtonElement>('nav [aria-current]');
      if (link?.parentElement) link.parentElement.scrollLeft = link.offsetLeft - 12;
    });
  }
  useEffect(() => { if (first) jump(first); }, [first, initial, focusKey]);
  if (!sections.length) return <p>Keine Bereiche freigegeben.</p>;
  return (
    <div ref={root} className={styles.desk}>
      <nav className={styles.links} aria-label="Direkt zum Bereich">
        {sections.map(({id}) => (
          <button type="button" key={id} aria-current={active === id ? "location" : undefined}
            onClick={() => jump(id)}>{areas[id][0]}</button>
        ))}
      </nav>
      {sections.map(section => (
        <Panel key={section.id} section={section} expanded={opened.has(section.id)}
          onToggle={() => {
            setActive(section.id);
            setOpened(previous => {
              const next = new Set(previous);
              if (next.has(section.id)) next.delete(section.id);
              else next.add(section.id);
              return next;
            });
          }} />
      ))}
    </div>
  );
}
