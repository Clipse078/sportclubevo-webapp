"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, X } from "lucide-react";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { useBacklogDrag } from "./useBacklogDrag";
import type { InitiativeBacklogRow } from "./InitiativeBacklogWorkspace";

type Proposal = Pick<InitiativeBacklogRow, "id" | "title" | "updatedAt">;

export default function BacklogOrder({ rows, onClose }: {
  rows: Proposal[];
  onClose: (result: "saved" | "reload" | "cancel") => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const [order, setOrder] = useState(rows);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(false);
  const [position, setPosition] = useState<{ id:string; value:string } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const dirty = order.some((row, i) => row.id !== rows[i]?.id);

  function move(index: number, to: number) {
    if (pending || reload || index === to || to < 0 || to >= order.length) return;
    const gripFocused = list.current?.children[index]?.querySelector("button") === document.activeElement;
    const next = [...order];
    const [row] = next.splice(index, 1);
    next.splice(to, 0, row);
    setPosition(null);
    setOrder(next);
    setMessage(row.title + " · Position " + (to + 1) + " von " + order.length);
    requestAnimationFrame(() => {
      const item = list.current?.children[to];
      const input = item?.querySelector("input");
      if (gripFocused) item?.querySelector("button")?.focus({ preventScroll: true });
      else if (input && !item?.contains(document.activeElement)) input.focus({preventScroll:true});
      item?.scrollIntoView?.({block:"nearest"});
    });
  }

  const { preview, handle } = useBacklogDrag(list, move, pending || reload || !!position);

  async function save() {
    if (!dirty || pending || reload) return;
    setPending(true);
    setError("");
    const result = await clubDevelopmentFetchJson<{ changed: number }>("/api/club-development/initiatives/backlog", {
      method:"PATCH", headers: {"Content-Type":"application/json"},
      body:JSON.stringify({order:order.map(({id, updatedAt}) => ({id, updatedAt}))}),
    });
    setPending(false);
    if (result.ok && Number.isInteger(result.data?.changed)) {
      onClose("saved");
      return;
    }
    setReload(true);
    setError(result.ok || result.status === null ? "Speichern nicht bestätigt. Bitte den Backlog neu laden." : result.message);
  }

  return (
    <section className="space-y-3" aria-label="Reihenfolge bearbeiten">
      <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">Aufgaben priorisieren</h3>
      <p className="text-sm text-[var(--text-2)]">Wichtigste Aufgaben nach oben ziehen oder mit den Pfeiltasten verschieben. Erst beim Speichern ändern sich die Prioritäten.</p>
      <div className="sr-only" role="status">{message}</div>
      <ol ref={list} className="divide-y divide-[var(--border)]">
        {order.map((row, i) => (
          <li key={row.id} data-rank-index={i}
            className={`flex scroll-mt-36 scroll-mb-20 flex-wrap items-center gap-2 py-2 text-sm
              ${preview?.from === i ? "bg-[var(--surface-2)]" : ""}
              ${preview?.to === i && i !== preview.from ? (i < preview.from ? "shadow-[inset_0_3px_var(--sce-primary)]" : "shadow-[inset_0_-3px_var(--sce-primary)]") : ""}`}>
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <button type="button" aria-label={"Verschieben · " + row.title}
                title="Ziehen oder mit Pfeiltasten verschieben"
                disabled={pending || reload || !!position}
                className="grid size-11 shrink-0 touch-none cursor-grab place-items-center rounded-xl text-[var(--sce-primary)] hover:bg-[var(--surface-2)] focus-visible:outline-2 active:cursor-grabbing disabled:opacity-40"
                {...handle(i)}
                onKeyDown={event => {
                  if (preview) return;
                  const positions: Record<string, number> = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: order.length - 1 };
                  const to = positions[event.key];
                  if (typeof to !== "number") return;
                  event.preventDefault();
                  move(i, to);
                }}
                onClick={event => {
                  if (event.detail === 0) event.currentTarget.closest("li")?.querySelector("input")?.focus();
                }}>
                <GripVertical size={19} aria-hidden />
              </button>
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{row.title}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <label className="flex items-center gap-2 text-xs">
                <span className="max-sm:sr-only">Position</span>
                <input type="number" inputMode="numeric" min={1} max={order.length} step={1}
                  aria-label={"Position · " + row.title} disabled={pending || reload}
                  value={position?.id === row.id ? position.value : String(i + 1)}
                  className="min-h-11 w-12 sm:w-16 rounded-xl border border-[var(--border)] bg-white px-2 text-sm tabular-nums"
                  onFocus={e => e.target.select()}
                  onChange={e => setPosition({id:row.id, value:e.target.value})}
                  onKeyDown={e => {
                    if (e.key === "Escape") setPosition(null);
                    if (e.key === "Enter" && e.currentTarget.value && e.currentTarget.reportValidity()) {
                      e.preventDefault();
                      move(i, Number(e.currentTarget.value)-1);
                      setPosition(null);
                    }
                  }}/>
              </label>
              {position?.id === row.id ? <>
                <button type="button" className="grid size-11 place-items-center rounded-xl bg-[var(--sce-primary)] text-white disabled:opacity-50"
                  aria-label={"Position übernehmen · " + row.title}
                  disabled={!Number.isInteger(Number(position.value)) || Number(position.value)<1 || Number(position.value)>order.length}
                  onClick={() => { move(i, Number(position.value)-1); setPosition(null); }}>
                  <Check size={18} aria-hidden/>
                </button>
                <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-[var(--surface-2)]"
                  aria-label={"Position zurücksetzen · " + row.title} onClick={() => setPosition(null)}>
                  <X size={18} aria-hidden/>
                </button>
              </> : ([-1, 1] as const).map(delta => (
                <button type="button" key={delta} aria-label={(delta < 0 ? "Nach oben · " : "Nach unten · ") + row.title}
                  disabled={pending || reload || !!position || !order[i+delta]} onClick={() => move(i, i+delta)}
                  className="grid size-11 place-items-center rounded-xl text-[var(--sce-primary)] hover:bg-[var(--surface-2)] disabled:opacity-30 max-sm:hidden">
                  {delta < 0 ? <ArrowUp size={17} aria-hidden/> : <ArrowDown size={17} aria-hidden/>}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] bg-white py-2">
        <button type="button" disabled={pending} className="min-h-11 px-3 text-sm" onClick={() => onClose(reload ? "reload" : "cancel")}>{reload ? "Neu laden" : "Abbrechen"}</button>
        {preview && <span className="order-first mr-auto self-center text-xs font-semibold text-[var(--sce-primary)]">
          <span className="max-sm:sr-only">{preview.to < 0 ? "Ausserhalb der Liste" : "Position " + (preview.to + 1) + " von " + order.length}</span>
          <span aria-hidden className="sm:hidden">{preview.to < 0 ? "–" : (preview.to + 1) + " / " + order.length}</span>
        </span>}
        {!reload && <button type="button" disabled={!dirty || pending || !!position || !!preview} onClick={save}
          className="min-h-11 rounded-xl bg-[var(--sce-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? "Speichert …" : "Speichern"}
        </button>}
      </div>
    </section>
  );
}
