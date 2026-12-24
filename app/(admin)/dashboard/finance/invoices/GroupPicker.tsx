"use client";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Users, UserMinus, Undo2 } from "lucide-react";
import { changeGroup, matchesGroup } from "@/lib/finance/invoicing/groups";
import type { Contact } from "@/lib/finance/invoicing/model";
import { kinds } from "@/lib/finance/invoicing/pricing";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import s from "./invoices.module.css";

export function Paged<T,>({
  people,
  render,
  label,
  focusable = false,
  pageActions,
}: {
  people: T[];
  render: (p: T, i: number) => ReactNode;
  label: string;
  focusable?: boolean;
  pageActions?: (rows: T[]) => ReactNode;
}) {
  const [page, set] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  const requestedFocus = useRef(false);
  const last = Math.max(0, Math.ceil(people.length / 25) - 1);
  const current = Math.min(page, last);
  const start = current * 25;
  const pageRows = people.slice(start, start + 25);
  const range = `${label} · ${start + 1}–${Math.min(start + 25, people.length)} von ${people.length}`;

  useLayoutEffect(() => {
    if (!requestedFocus.current) return;
    requestedFocus.current = false;
    results.current?.focus({ preventScroll: true });
    results.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [current]);

  function goToPage(next: number) {
    if (next < 0 || next > last || next === current) return;
    requestedFocus.current = true;
    set(next);
  }
  return (
    <div>
      {last > 0 && (
        <div className={s.bar}>
          <span role="status">
            {range}
          </span>
          <div className={s.actions}>
            {pageActions?.(pageRows)}
            <button type="button" disabled={!current} onClick={() => goToPage(current - 1)}>
              Vorherige
            </button>
            <button
              type="button"
              disabled={current === last}
              onClick={() => goToPage(current + 1)}
            >
              Nächste
            </button>
          </div>
        </div>
      )}
      <div key={current} ref={results} className={s.scroll}
        role={focusable || last > 0 ? "region" : undefined}
        aria-label={last > 0 ? range : focusable ? label : undefined}
        tabIndex={focusable ? 0 : last > 0 ? -1 : undefined}
      >
        {pageRows.map((p, i) => render(p, start + i))}
      </div>
    </div>
  );
}

function labels(p:Contact) {
  return [...new Set([...(p.groupLabels ?? []), ...(p.teams ?? []).map(t=>t.name),
    ...(p.categories ?? []).filter(k=>k!=="OTHER" || !p.groupLabels?.length).map(k=>kinds[k as keyof typeof kinds] ?? k)])];
}

export function GroupPicker({
  people,
  single = false,
  members,
  selected,
  change,
  billed,
  problems,
}: {
  people: Contact[];
  single?: boolean;
  members: boolean;
  selected: Contact[];
  change: (v: Contact[], single: boolean) => void;
  billed: Set<string>;
  problems: Set<string>;
}) {
  const [division,setDivision] = useState("");
  const divisions = useMemo(()=>[...new Set(people.flatMap(p=>p.groupLabels ?? []))].sort((a,b)=>a.localeCompare(b,"de")), [people]);
  const [group, setGroup] = useState("");
  const [team, setTeam] = useState("");
  const [query, search] = useState("");
  const [scope, show] = useState("");
  const [undo, remember] = useState<{
    before: Contact[];
    after: Contact[];
    wasSingle: boolean;
  } | null>(null);
  const chosen = useMemo(() => new Map(selected.map((p) => [p.key, p])), [selected]);
  const teams = useMemo(() => [
    ...new Map(
      people.flatMap((p) => p.teams ?? []).map((t) => [t.id, t.name]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], "de")), [people]);
  const groups = useMemo(() => [...new Set(people.flatMap((p) => p.categories ?? []))].sort(), [people]);
  // Keep filtering local. Rebuild only when the underlying contacts or draft edits change.
  const index = useMemo(() => new Map(people.map(person => {
    const contact = chosen.get(person.key) ?? person;
    const pills = labels(contact);
    const searchText = [contact.name, contact.email, ...pills].join(" ").toLowerCase();
    return [contact.key, { pills, searchText }] as const;
  })), [people, chosen]);
  const term = query.trim().toLowerCase();
  const matches = people
    .map((p) => chosen.get(p.key) ?? p)
    .filter(
      (p) =>
        matchesGroup(p, group, team) && (!division || p.groupLabels?.includes(division)) &&
        (!term || index.get(p.key)?.searchText.includes(term)) &&
        (scope === "selected"
          ? chosen.has(p.key)
          : scope === "unselected"
            ? !chosen.has(p.key)
            : scope === "unbilled"
              ? !billed.has(p.key)
              : scope === "billed"
                ? billed.has(p.key)
                : scope === "pdf"
                  ? !p.email
                  : scope === "problem"
                    ? problems.has(p.key)
                    : true),
    );
  const count = matches.filter((p) => chosen.has(p.key)).length;
  const overLimit = selected.length + matches.length - count > 1000;
  function apply(list: Contact[], add: boolean) {
    const after = changeGroup(selected, list, add);
    if (after.length > 1000 && add) return;
    remember({ before: selected, after, wasSingle: single });
    change(after, single && after.length <= 1);
  }
  return (
    <>
      <div className={s.grid}>
        <label>
          Suche
          <input
            type="search"
            aria-label="Empfänger suchen" placeholder="Name, E-Mail, Team oder Gruppe"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {members && divisions.length > 0 && <label>Gruppe
          <select value={division} onChange={e=>setDivision(e.target.value)}>
            <option value="">Alle Gruppen</option>
            {divisions.map(d=><option key={d}>{d}</option>)}
          </select>
        </label>}
        {members && groups.length > 0 && (
          <label>
            Mitgliedschaft
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">Alle Mitgliedschaften</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {kinds[g as keyof typeof kinds] ?? g}
                </option>
              ))}
            </select>
          </label>
        )}
        {members && teams.length > 0 && (
          <label>
            Team
            <select
              aria-label="Team"
              value={team}
              onChange={(e) => setTeam(e.target.value)}
            >
              <option value="">Alle Teams</option>
              {teams.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Ansicht
          <select value={scope} onChange={(e) => show(e.target.value)}>
            <option value="">Alle Kontakte</option>
            <option value="selected">Ausgewählt</option>
            <option value="unselected">Nicht ausgewählt</option>
            <option value="unbilled">Ohne Rechnung in diesem Lauf</option>
            <option value="billed">Bereits in diesem Lauf erfasst</option>
            <option value="problem">Auswahl mit Prüfbedarf</option>
            <option value="pdf">Ohne E-Mail</option>
          </select>
        </label>
      </div>
      <div className={s.groupBar}>
        <div className={s.bar}>
          <strong aria-live="polite">
            {count} von {matches.length} Treffern ausgewählt
          </strong>
          <button
            onClick={() => {
              setDivision("");
              setTeam("");
              setGroup("");
              show("");
              search("");
            }}
          >
            Filter zurücksetzen
          </button>
        </div>
        <p>
          Alle Seiten · {selected.length - count} ausserhalb des Filters bleiben
          ausgewählt.
        </p>
        <div className={s.actions}>
          <button
            className={s.primary}
            disabled={overLimit || matches.length === count}
            onClick={() => apply(matches, true)}
          >
            <Users size={16} />
            Alle {matches.length} auswählen{single && selected.length + matches.length - count > 1 ? " · Sammellauf" : ""}
          </button>
          <button disabled={!count} onClick={() => apply(matches, false)}>
            <UserMinus size={16} />
            {count} Treffer abwählen
          </button>
          {undo?.after === selected && (
            <button
              onClick={() => {
                change(undo.before, undo.wasSingle);
                remember(null);
              }}
            >
              <Undo2 size={16} />
              Rückgängig
            </button>
          )}
        </div>
      </div>
      {overLimit && <p role="status">Maximal 1’000 pro Lauf. Bitte nach Seite auswählen, Treffer eingrenzen oder Auswahl verkleinern.</p>}
      {matches.length === 0 ? (
        <p>Keine Treffer. Filter anpassen oder zurücksetzen.</p>
      ) : (
        <Paged
          key={JSON.stringify([query, group, team, scope, division])}
          label="Treffer"
          people={matches}
          pageActions={(rows) => {
            const onPage = rows.filter(p => chosen.has(p.key)).length;
            const remove = onPage === rows.length;
            const nextSize = selected.length + rows.length - onPage;
            return (
              <button
                type="button"
                disabled={!remove && nextSize > 1000}
                onClick={() => apply(rows, !remove)}
              >
                {remove ? `Seite abwählen (${onPage})` : `Seite auswählen (${rows.length})`}
                {!remove && single && nextSize > 1 && " · Sammellauf"}
              </button>
            );
          }}
          render={(p) => (
            <label key={p.key} className={s.person}>
              <SceCheckbox
                checked={chosen.has(p.key)}
                disabled={!single && !chosen.has(p.key) && selected.length>=1000}
                onChange={() => single ? change(chosen.has(p.key) ? [] : [p], true) : apply([p], !chosen.has(p.key))}
              />
              <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32} />
              <span>
                {p.name}
                {!!index.get(p.key)?.pills.length && <span className="mt-1 flex flex-wrap gap-1">
                  {index.get(p.key)?.pills.map(label=><span key={label} className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)]">{label}</span>)}
                </span>}
                <small>
                  {[

                    p.email || "Nur PDF",
                    billed.has(p.key) ? "Im Lauf erfasst" : "",
                    problems.has(p.key) ? "Prüfen" : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
            </label>
          )}
        />
      )}
    </>
  );
}
