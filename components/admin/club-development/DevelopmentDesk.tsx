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
export type Section = { id: Area; detail: string; startClosed?: boolean; content: ReactNode };

function Panel({ section, expanded, onToggle }: {
  section: Section;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [visited, setVisited] = useState(expanded);
  if (expanded && !visited) setVisited(true);
  const { id, detail, content } = section;
  const [label, Icon] = areas[id];
  return (
    <section className={styles.panel} aria-labelledby={"title-" + id} data-open={expanded}>
      <h2>
        <button className={styles.toggle} type="button" id={"title-" + id}
          aria-label={label + " · " + detail} aria-expanded={expanded} aria-controls={"body-" + id} onClick={onToggle}>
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
  const defaults = sections.filter(s => !s.startClosed && (s.id === "strategie" || s.id === "ziele"));
  const [active, setActive] = useState<Area | undefined>(first ?? defaults[0]?.id ?? sections[0]?.id);
  const [opened, setOpened] = useState<Set<Area>>(() => new Set(
    first ? [first] : defaults.length ? defaults.map(s => s.id) : sections.slice(0,1).map(s => s.id)
  ));
  const root = useRef<HTMLDivElement>(null);
  function jump(id: Area) {
    setOpened(previous => new Set(previous).add(id));
    setActive(id);
    requestAnimationFrame(() => {
      const target = root.current?.querySelector<HTMLButtonElement>("#title-" + id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({block: "start", behavior: "instant"});

    });
  }
  useEffect(() => {
    if (!first) return;
    const frame = requestAnimationFrame(() => jump(first));
    return () => cancelAnimationFrame(frame);
  }, [first, focusKey]);
  if (!sections.length) return <p>Keine Bereiche freigegeben.</p>;
  return (
    <div ref={root} className={styles.desk}>
      <nav className={styles.links} aria-label="Direkt zum Bereich">
        {sections.map(({id}) => (
          <button type="button" key={id} aria-current={active === id ? "location" : undefined}
            onClick={() => jump(id)}>{areas[id][0]}</button>
        ))}
      </nav>
      <label className={styles.mobile}>
        <span>Bereich</span>
        <select value="" onChange={event => jump(event.target.value as Area)}>
          <option value="" disabled>Direkt zu …</option>
          {sections.map(({id}) => <option key={id} value={id}>{areas[id][0]}</option>)}
        </select>
      </label>
      {sections.map(section => (
        <Panel key={section.id} section={section} expanded={opened.has(section.id)}
          onToggle={() => {
            setActive(opened.has(section.id) ? undefined : section.id);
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
