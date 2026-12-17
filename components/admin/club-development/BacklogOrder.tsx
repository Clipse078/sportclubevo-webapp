"use client";

import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import { memo, useCallback, useLayoutEffect, useMemo, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, GripVertical, X, ChevronDown } from "lucide-react";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { moveRankedRows, dropPosition } from "./backlog-ranking";
import { useBacklogDrag } from "./useBacklogDrag";


// Keep the 150 unchanged SVG subtrees stable while selecting or dragging on a full page.
const gripIcon = <GripVertical size={19} aria-hidden />;
const upIcon = <ArrowUp size={17} aria-hidden />;
const downIcon = <ArrowDown size={17} aria-hidden />;

type Proposal = {id:string; title:string; updatedAt?:string};

export default function BacklogOrder({ rows, onClose, targetId, kind = "backlog" }: {
  kind?: "backlog" | "goal" | "planned" | "task";
  targetId?: string;
  rows: Proposal[];
  onClose: (result: "saved" | "reload" | "cancel") => void;
}) {
  const noun = kind === "goal" ? "Ziele" : kind === "planned" ? "Phasen" : "Aufgaben";
  const [baseline] = useState(rows);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const [order, setOrder] = useState(rows);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(false);
  const [position, setPosition] = useState<{ id:string; value:string } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const dirty = useMemo(() => order.some((row, i) => row.id !== baseline[i]?.id), [order, baseline]);

  const [page, setPage] = useState(0);
  const offset = page * 50;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [destination, setDestination] = useState("");
  const [undo, setUndo] = useState<Proposal[] | null>(null);
  const shortcutAt = useRef(0);
  const [menu, setMenu] = useState<{x:number; y:number; index:number} | null>(null);
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    popup.current?.querySelector("button")?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (!popup.current?.contains(event.target as Node)) setMenu(null);
    };
    const close = () => setMenu(null);
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);
  const locked = pending || reload || !!position;

  function select(i: number, range: boolean, toggle: boolean) {
    if (locked) return;
    const id = order[i].id;
    const start = range ? order.findIndex(row => row.id === anchor.current) : -1;
    const next = toggle ? new Set(selected) : new Set<string>();
    if (range && start >= 0) {
      for (let n = Math.min(start, i); n <= Math.max(start, i); n++) next.add(order[n].id);
    } else {
      if (next.has(id)) next.delete(id);
      else next.add(id);
      anchor.current = id;
    }
    if (!next.size) setToolsOpen(false);
    setSelected(next);
    setDestination("");
  }

  function apply(ids: Set<string>, to: number, index: number) {
    if (pending || reload || to < 0) return;
    const next = moveRankedRows(order, ids, to);
    if (next === order) return;
    const row = order[index];
    const gripFocused = list.current?.children[index - offset]?.querySelector("button") === document.activeElement;
    setToolsOpen(false);
    setUndo(order);
    setPosition(null);
    setDestination("");
    setOrder(next);
    const first = next.findIndex(item => ids.has(item.id));
    setMessage((ids.size > 1 ? ids.size + " " + noun : row.title) + " · Position " + (first + 1) + " von " + order.length);
    const focusIndex = gripFocused ? next.indexOf(row) : first;
    setPage(Math.floor(focusIndex / 50));
    requestAnimationFrame(() => {
      const item = list.current?.children[focusIndex % 50];
      if (gripFocused) item?.querySelector("button")?.focus({ preventScroll: true });
      else if (!item?.contains(document.activeElement)) item?.querySelector("button")?.focus({preventScroll:true});
      item?.scrollIntoView?.({block:"nearest"});
    });
  }

  function move(index: number, to: number) {
    if (to < 0 || to >= order.length) return;
    const id = order[index].id;
    const ids = selected.has(id) ? selected : new Set([id]);
    if (!selected.has(id) && selected.size) { setSelected(new Set()); setToolsOpen(false); }
    apply(ids, to, index);
  }

  // Avoid rebuilding every number input on selection changes. Event handlers still
  // need the latest committed selection, including changes on other pages.
  const currentMove = useRef(move);
  useLayoutEffect(() => { currentMove.current = move; });
  const moveFromControls = useCallback((index: number, to: number) => currentMove.current(index, to), []);

  function dragged(index: number, to: number) {
    if (index === to) return;
    if (!selected.has(order[index].id)) return move(index, to);
    apply(selected, dropPosition(order, selected, index, to), index);
  }

  const { preview, handle } = useBacklogDrag(list, dragged, locked);
  const selectedStart = selected.size ? order.findIndex(row => selected.has(row.id)) : -1;
  const maxStart = order.length - selected.size + 1;
  const blockDrag = preview && selected.has(order[preview.from].id);
  const landing = preview && blockDrag ? dropPosition(order, selected, preview.from, preview.to) : preview?.to;
  const actionClass = "min-h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm font-medium disabled:opacity-50";
  async function save() {
    if (!dirty || pending || reload) return;
    setPending(true);
    setError("");
    const result = await clubDevelopmentFetchJson<{ changed: number }>(kind === "task" && targetId
      ? "/api/club-development/targets/"+encodeURIComponent(targetId)+"/tasks"
      : kind !== "backlog"
      ? "/api/club-development/umsetzungsplanung/" + kind + "-order"
      : "/api/club-development/initiatives/backlog", kind !== "backlog" ? {
      method:"PUT", headers:{"Content-Type":"application/json"},
      body: JSON.stringify({before:baseline.map(row=>row.id), orderedIds:order.map(row=>row.id)}),
    } : {
      method:"PATCH", headers: {"Content-Type":"application/json"},
      body:JSON.stringify({order:order.map(({id, updatedAt}) => ({id, updatedAt}))}),
    });
    setPending(false);
    if (result.ok && Number.isInteger(result.data?.changed)) {
      onClose("saved");
      return;
    }
    setReload(true);
    setError(result.ok || result.status === null ? "Speichern nicht bestätigt. Bitte die Liste neu laden." : result.message);
  }

  return (
    <section className="space-y-3 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0" aria-label="Reihenfolge bearbeiten">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-32 text-lg font-semibold outline-none">{noun} priorisieren</h3>
      <p className="text-sm text-[var(--text-2)]">Am Griff ziehen oder Position eingeben. <span className="hidden sm:inline">Umschalt für Bereiche, Strg oder ⌘ für einzelne {noun}. </span>Mit Speichern bestätigen.</p>
      <div className="sr-only" role="status">{message}</div>
      <div className="sticky top-28 z-10 [@media(max-height:680px)]:gap-1 [@media(max-height:680px)]:py-1 flex flex-wrap items-center gap-2 border-y border-[var(--border)] bg-white py-2">
        <label className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold [@media(max-height:680px)]:text-xs">
          <SceCheckbox aria-label="Alle auswählen" className="size-4 accent-[var(--sce-primary)]"
            ref={input => { if (input) input.indeterminate = selected.size > 0 && selected.size < order.length; }}
            checked={selected.size === order.length} disabled={locked}
            onChange={event => { anchor.current = null; setToolsOpen(false); setSelected(new Set(event.target.checked ? order.map(row => row.id) : [])); }} />
          <span aria-live="polite" className={selected.size && !reload ? "max-sm:sr-only [@media(max-height:680px)]:sr-only" : undefined}>{selected.size ? selected.size + " ausgewählt" : order.length + " " + noun}</span>
        </label>
        {selected.size > 0 && !reload && (
          <button type="button" aria-label={selected.size + " gewählt – Auswahloptionen"} aria-expanded={toolsOpen}
            className="hidden max-sm:flex [@media(max-height:680px)]:flex min-h-11 items-center gap-1 rounded-xl border border-[var(--border)] bg-orange-50 px-2 text-xs font-semibold text-[var(--sce-primary)]"
            onClick={() => setToolsOpen(!toolsOpen)}>
            {selected.size} gewählt <ChevronDown size={15} aria-hidden className={toolsOpen ? "rotate-180" : undefined} />
          </button>
        )}
        {order.length > 50 && <select aria-label="Positionen anzeigen" className={actionClass + " max-sm:px-1"} disabled={locked || !!preview}
          value={page} onChange={event => { setPage(+event.target.value); list.current?.scrollIntoView?.({block:"start"}); }}>
          {Array.from({length:Math.ceil(order.length / 50)}, (_, n) =>
            <option key={n} value={n}>{n * 50 + 1}–{Math.min(order.length, n * 50 + 50)}</option>)}
        </select>}
        <div hidden={reload} className={reload ? "hidden" : toolsOpen || !selected.size ? "contents" : "contents max-sm:hidden [@media(max-height:680px)]:hidden"}>
        {selected.size > 0 && <>
          <div className="grid w-full grid-cols-2 gap-2 sm:contents max-sm:[&>button]:px-1 max-sm:[&>button]:text-xs">
          <button type="button" disabled={locked} className={actionClass} onClick={() => apply(selected, 0, selectedStart)}>Ganz nach oben</button>
          <button type="button" disabled={locked} className={actionClass} onClick={() => apply(selected, maxStart - 1, selectedStart)}>Ganz nach unten</button>
          </div>
          <div className="flex min-w-0 basis-52 grow items-center gap-1 whitespace-nowrap sm:grow-0 max-sm:[&>button]:px-2">
            <input aria-label="Erste Position der Auswahl" className="min-h-11 w-24 max-sm:flex-1 max-sm:min-w-0 rounded-xl border border-[var(--border)] px-2 text-sm"
              placeholder="Position" type="number" inputMode="numeric" min={1} max={maxStart} value={destination} disabled={locked}
              onChange={event => setDestination(event.target.value)}
              onKeyDown={event => { if (event.key === "Enter" && destination && event.currentTarget.reportValidity()) apply(selected, Number(destination)-1, selectedStart); }} />
            <button type="button" className={actionClass}
              disabled={locked || !Number.isInteger(+destination) || +destination < 1 || +destination > maxStart}
              onClick={() => apply(selected, Number(destination)-1, selectedStart)}>Verschieben</button>
          </div>
          <button type="button" className={actionClass} disabled={locked} onClick={() => { setSelected(new Set()); setToolsOpen(false); anchor.current = null; }} aria-label="Auswahl aufheben" title="Auswahl aufheben"><X size={17} aria-hidden /></button>
        </>}
        </div>
        {undo && !reload && <button type="button" className={actionClass} disabled={locked}
          onClick={() => { const restored = undo.findIndex(item=>selected.has(item.id)); if (restored >= 0) setPage(Math.floor(restored/50)); setOrder(undo); setUndo(null); setMessage("Verschieben rückgängig gemacht."); }}>Rückgängig</button>}
      </div>
      <ol ref={list} className="scroll-mt-80 divide-y divide-[var(--border)]">
        {order.slice(offset, offset + 50).map((row, local) => {
          const i = offset + local;
          return (
          <li key={row.id} data-rank-index={i} data-selected={selected.has(row.id)}
            onContextMenu={event => {
              if (locked || preview || event.target instanceof HTMLInputElement) return;
              event.preventDefault();
              if (!selected.has(row.id)) select(i, false, false);
              const rect = event.currentTarget.getBoundingClientRect();
              setMenu({ index:i, x:Math.max(8, Math.min(event.clientX || rect.left, innerWidth - 224)),
                y:Math.max(8, Math.min(event.clientY || rect.top, innerHeight - 180)) });
            }}
            onKeyDown={event => {
              if (locked || preview || event.target instanceof HTMLInputElement || event.altKey || event.metaKey || event.ctrlKey) return;
              const key = event.key.toLowerCase();
              if (key === "s") { shortcutAt.current = Date.now(); return; }
              if (Date.now() - shortcutAt.current < 1200 && (key === "t" || key === "b")) {
                event.preventDefault();
                move(i, key === "t" ? 0 : order.length - 1);
              }
              shortcutAt.current = 0;
            }}
            className={`flex scroll-mt-80 data-[selected=true]:bg-orange-50 scroll-mb-36 flex-wrap items-center gap-2 py-2 text-sm
              ${preview?.from === i ? "bg-[var(--surface-2)]" : ""}
              ${preview?.to === i && landing !== -1 && i !== preview.from ? (i < preview.from ? "shadow-[inset_0_3px_var(--sce-primary)]" : "shadow-[inset_0_-3px_var(--sce-primary)]") : ""}`}>
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <SceCheckbox className="ml-2 size-4 shrink-0 accent-[var(--sce-primary)]" checked={selected.has(row.id)}
                aria-label={"Auswählen · " + row.title} disabled={locked} onChange={() => {}}
                onClick={event => select(i, event.shiftKey, true)} />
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
                  if (event.detail === 0) event.currentTarget.closest("li")?.querySelector<HTMLInputElement>("input[type=number]")?.focus();
                }}>
                {gripIcon}
              </button>
              <button type="button" className="min-h-11 min-w-0 flex-1 select-none text-left font-medium [overflow-wrap:anywhere]"
                aria-pressed={selected.has(row.id)} disabled={locked}
                onClick={event => select(i, event.shiftKey, event.ctrlKey || event.metaKey || (event.detail > 0 && window.matchMedia?.("(pointer: coarse)")?.matches === true))}>{row.title}</button>
            </div>
            <PositionControls row={row} i={i} count={order.length} disabled={pending || reload}
              position={position} setPosition={setPosition} move={moveFromControls} />
          </li>
        );})}
      </ol>
      {menu && !locked && (
        <div ref={popup} role="group" aria-label="Auswahl verschieben"
          style={{left:menu.x, top:menu.y}}
          className="fixed z-[100] grid w-[216px] rounded-2xl border border-[var(--border)] bg-white p-1 text-sm shadow-lg"
          onKeyDown={e => {
            if (e.key === "Escape") {
              e.preventDefault();
              setMenu(null);
              list.current?.children[menu.index - offset]?.querySelector("button")?.focus({ preventScroll:true });
            }
          }}>
          {(["An den Anfang", "Ans Ende"] as const).map((label,n) =>
            <button key={label} type="button"
              className="flex min-h-11 items-center justify-between rounded-xl px-3 hover:bg-orange-50 focus-visible:bg-orange-50"
              onClick={() => { setMenu(null); move(menu.index, n ? order.length - 1 : 0); }}>
              {label}<kbd aria-hidden className="text-xs text-[var(--text-2)]">{n ? "S B" : "S T"}</kbd>
            </button>
          )}
        </div>
      )}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 lg:bottom-0 shadow-[0_-5px_14px_-10px_rgba(60,35,12,0.35)] flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] bg-white py-2">
        {error && <p role="alert" className="flex-1 text-sm text-red-800">{error}</p>}
        <button type="button" disabled={pending} className="min-h-11 px-3 text-sm" onClick={() => onClose(reload ? "reload" : "cancel")}>{reload ? "Neu laden" : "Abbrechen"}</button>
        {preview && <span className="order-first mr-auto self-center text-xs font-semibold text-[var(--sce-primary)]">
          <span className="max-sm:sr-only">{landing === -1 ? "Ausserhalb der Liste" : "Position " + ((landing ?? 0) + 1) + " von " + order.length}</span>
          <span aria-hidden className="sm:hidden">{landing === -1 ? "–" : ((landing ?? 0) + 1) + " / " + order.length}</span>
        </span>}
        {!reload && <button type="button" disabled={!dirty || pending || !!position || !!preview} onClick={save}
          className="min-h-11 rounded-xl bg-[var(--sce-primary)] px-4 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? "Speichert …" : "Speichern"}
        </button>}
      </div>
    </section>
  );
}

const PositionControls = memo(function PositionControls({
  row, i, count, disabled, position, setPosition, move,
}: {
  row: Proposal;
  i: number;
  count: number;
  disabled: boolean;
  position: { id: string; value: string } | null;
  setPosition: (next: { id: string; value: string } | null) => void;
  move: (from: number, to: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <label className="flex items-center gap-2 text-xs">
        <span className="max-sm:sr-only">Position</span>
        <input type="number" inputMode="numeric" min={1} max={count} step={1}
          aria-label={"Position · " + row.title} disabled={disabled}
          value={position?.id === row.id ? position.value : String(i + 1)}
          className="min-h-11 w-16 rounded-xl border border-[var(--border)] bg-white px-1 text-center text-sm tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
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
          disabled={!Number.isInteger(Number(position.value)) || Number(position.value)<1 || Number(position.value)>count}
          onClick={() => { move(i, Number(position.value)-1); setPosition(null); }}>
          <Check size={18} aria-hidden/>
        </button>
        <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-[var(--surface-2)]"
          aria-label={"Position zurücksetzen · " + row.title} onClick={() => setPosition(null)}>
          <X size={18} aria-hidden/>
        </button>
      </> : ([-1, 1] as const).map(delta => (
        <button type="button" key={delta} aria-label={(delta < 0 ? "Nach oben · " : "Nach unten · ") + row.title}
          disabled={disabled || !!position || i + delta < 0 || i + delta >= count} onClick={() => move(i, i+delta)}
          className="grid size-11 place-items-center rounded-xl text-[var(--sce-primary)] hover:bg-[var(--surface-2)] disabled:opacity-30 max-sm:hidden">
          {delta < 0 ? upIcon : downIcon}
        </button>
      ))}
    </div>
  );
});
