"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Users, UserMinus, Undo2 } from "lucide-react";
import { changeGroup, matchesGroup } from "@/lib/finance/invoicing/groups";
import type { Contact } from "@/lib/finance/invoicing/model";
import { kinds } from "@/lib/finance/invoicing/pricing";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import s from "./invoices.module.css";

export function Paged({
  people,
  render,
  label,
  focusable = false,
}: {
  people: Contact[];
  render: (p: Contact, i: number) => ReactNode;
  label: string;
  focusable?: boolean;
}) {
  const [page, set] = useState(0);
  const last = Math.max(0, Math.ceil(people.length / 25) - 1);
  const current = Math.min(page, last);
  const start = current * 25;
  return (
    <div>
      {last > 0 && (
        <div className={s.bar}>
          <span>
            {label} · {start + 1}–{Math.min(start + 25, people.length)} von{" "}
            {people.length}
          </span>
          <div className={s.actions}>
            <button disabled={!current} onClick={() => set(current - 1)}>
              Vorherige
            </button>
            <button
              disabled={current === last}
              onClick={() => set(current + 1)}
            >
              Nächste
            </button>
          </div>
        </div>
      )}
      <div key={current} className={s.scroll}
        role={focusable ? "region" : undefined}
        aria-label={focusable ? label : undefined}
        tabIndex={focusable ? 0 : undefined}
      >
        {people.slice(start, start + 25).map((p, i) => render(p, start + i))}
      </div>
    </div>
  );
}

export function GroupPicker({
  people,
  members,
  selected,
  change,
  billed,
  problems,
}: {
  people: Contact[];
  members: boolean;
  selected: Contact[];
  change: (v: Contact[]) => void;
  billed: Set<string>;
  problems: Set<string>;
}) {
  const [group, setGroup] = useState("");
  const [team, setTeam] = useState("");
  const [query, search] = useState("");
  const [scope, show] = useState("");
  const [undo, remember] = useState<{
    before: Contact[];
    after: Contact[];
  } | null>(null);
  const chosen = useMemo(() => new Map(selected.map((p) => [p.key, p])), [selected]);
  const teams = useMemo(() => [
    ...new Map(
      people.flatMap((p) => p.teams ?? []).map((t) => [t.id, t.name]),
    ).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], "de")), [people]);
  const groups = useMemo(() => [...new Set(people.flatMap((p) => p.categories ?? []))].sort(), [people]);
  const term = query.trim().toLowerCase();
  const matches = people
    .map((p) => chosen.get(p.key) ?? p)
    .filter(
      (p) =>
        matchesGroup(p, group, team) &&
        (p.name + " " + p.email)
          .toLowerCase()
          .includes(term) &&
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
  function apply(list: Contact[], add: boolean) {
    const after = changeGroup(selected, list, add);
    remember({ before: selected, after });
    change(after);
  }
  return (
    <>
      <div className={s.grid}>
        <label>
          Suche
          <input
            type="search"
            placeholder="Name oder E-Mail"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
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
            disabled={matches.length === count}
            onClick={() => apply(matches, true)}
          >
            <Users size={16} />
            Alle {matches.length} auswählen
          </button>
          <button disabled={!count} onClick={() => apply(matches, false)}>
            <UserMinus size={16} />
            {count} abwählen
          </button>
          {undo?.after === selected && (
            <button
              onClick={() => {
                change(undo.before);
                remember(null);
              }}
            >
              <Undo2 size={16} />
              Rückgängig
            </button>
          )}
        </div>
      </div>
      {matches.length === 0 ? (
        <p>Keine Treffer. Filter anpassen oder zurücksetzen.</p>
      ) : (
        <Paged
          key={JSON.stringify([query, group, team, scope])}
          label="Treffer"
          people={matches}
          render={(p) => (
            <label key={p.key} className={s.person}>
              <SceCheckbox
                checked={chosen.has(p.key)}
                onChange={() => apply([p], !chosen.has(p.key))}
              />
              <PersonAvatar name={p.name} imageUrl={p.imageUrl} size={32} />
              <span>
                {p.name}
                <small>
                  {[
                    p.teams?.map((t) => t.name).join(", "),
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
