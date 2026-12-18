"use client";

import { useEffect, useTransition, useRef, useState, type ReactNode } from "react";
import { Compass, Goal, ListChecks, Layers3, CalendarRange, LayoutDashboard } from "lucide-react";
import { useRouter } from "next/navigation";
import styles from "./DevelopmentDesk.module.css";

const areas = {
  uebersicht: ["Übersicht", LayoutDashboard],
  strategie: ["Strategien", Compass],
  ziele: ["Ziele", Goal],
  aufgaben: ["Aufgaben", ListChecks],
  vorhaben: ["Prioritäten", Layers3],
  umsetzungsphasen: ["Umsetzungsphasen", CalendarRange],
} as const;

export type Area = keyof typeof areas;
export type Section = { id: Area; deferred?: boolean; detail: string; content: ReactNode };
const groups: { label: string; ids: Area[] }[] = [
  { label: "Strategie & Ziele", ids: ["ziele", "strategie", "uebersicht"] },
  { label: "Backlog", ids: ["vorhaben", "aufgaben"] },
  { label: "Phasen", ids: ["umsetzungsphasen"] },
];

// Fetch code on navigation intent only. Data still goes through the authorised page.
function warmPlanning() {
  void import("./UmsetzungsplanungWorkspace").catch(() => undefined);
}

function Panel({ section, active }: { section: Section; active: boolean }) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  const { id, detail, content } = section;
  const [label, Icon] = areas[id];
  return (
    <section className={styles.panel} hidden={!active} id={"body-" + id} aria-labelledby={"title-" + id}>
      <header className={styles.head}>
        <h2 id={"title-" + id} tabIndex={-1}>
          <Icon size={18} aria-hidden />
          {label}
        </h2>
        <span className={styles.detail}>{detail}</span>
      </header>
      <div className={styles.content}>{(visited || active) && content}</div>
    </section>
  );
}

export default function DevelopmentDesk({ sections, initial, focusKey }: { focusKey?: string; sections: Section[]; initial?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const visible = groups.flatMap(group => {
    const ids = group.ids.filter(id => sections.some(s => s.id === id));
    if (!ids.length) return [];
    const label = ids.length === 1 && ids[0] !== "umsetzungsphasen" ? areas[ids[0]][0] : group.label;
    return [{ label, ids }];
  });
  const fallback = visible[0]?.ids[0];
  const first = sections.find(s => s.id === initial)?.id ?? fallback;
  const [selected, setSelected] = useState<Area | undefined>(first);
  const routeKey = JSON.stringify([first, initial, focusKey]);
  const [previousRoute, setPreviousRoute] = useState(routeKey);
  if (previousRoute !== routeKey) {
    setPreviousRoute(routeKey);
    setSelected(first);
  }
  const active = sections.some(s => s.id === selected && !s.deferred) ? selected : first;
  const current = visible.find(g => active && g.ids.includes(active));
  const root = useRef<HTMLDivElement>(null);
  const available = sections.map(s=>s.id).join(",");
  useEffect(() => {
    if (!initial || !first) return;
    const focusAtCommit = document.activeElement;
    const frame = requestAnimationFrame(() => {
      // A user may have started typing or moved focus while the route hydrated.
      const panel = root.current?.querySelector<HTMLElement>("#body-" + first);
      if (!panel || panel.hidden || panel.contains(document.activeElement)) return;
      if (document.activeElement !== document.body &&
          (document.activeElement !== focusAtCommit || !root.current?.contains(document.activeElement))) return;
      panel.querySelector<HTMLElement>("#title-" + first)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [first, initial, focusKey]);
  useEffect(() => {
    function restore() {
      const requested = new URLSearchParams(window.location.search).get("ansicht");
      setSelected(available.split(",").find(id => id === requested) as Area | undefined ?? fallback);
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [available, fallback]);

  function show(id: Area) {
    if (pending || id === active) return;
    requestAnimationFrame(() => {
      const nav = root.current;
      if (nav && nav.getBoundingClientRect().top < 64) nav.scrollIntoView({block:"start"});
    });
    const next = new URL(window.location.href);
    next.searchParams.set("ansicht", id);
    if (sections.find(section => section.id === id)?.deferred) {
      next.searchParams.set("bereiche", sections.filter(section => !section.deferred).map(section => section.id).join(","));
      startTransition(() => router.push(next.pathname + next.search + next.hash, {scroll:false}));
      return;
    }
    window.history.pushState(null, "", next);
    setSelected(id);
  }
  if (!current) return <p>Keine Bereiche freigegeben.</p>;
  return (
    <div aria-busy={pending} ref={root} className={styles.desk}>
      <nav className={styles.links} aria-label="Vereinsentwicklung">
        {visible.map(group => (
          <button key={group.label} type="button" aria-current={group === current ? "page" : undefined}
            onPointerEnter={group.ids[0] === "umsetzungsphasen" ? warmPlanning : undefined}
            onFocus={group.ids[0] === "umsetzungsphasen" ? warmPlanning : undefined}
            onTouchStart={group.ids[0] === "umsetzungsphasen" ? warmPlanning : undefined}
            onClick={() => show(group.ids[0])}>{group.label}</button>
        ))}
        {pending && <span role="status" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[var(--sce-primary)] motion-safe:animate-pulse">
          <span className="sr-only">Bereich wird geladen …</span>
        </span>}
      </nav>
      {current.ids.length > 1 && <div role="group" aria-label={current.label} className={styles.tools}>
        {current.ids.map(id => (
          <button type="button" key={id} aria-pressed={id===active} onClick={() => show(id)}>
            {id==="ziele" ? "Zielplanung" : areas[id][0]}
          </button>
        ))}
      </div>}
      {sections.map(section => <Panel key={section.id} section={section} active={active === section.id} />)}
    </div>
  );
}
