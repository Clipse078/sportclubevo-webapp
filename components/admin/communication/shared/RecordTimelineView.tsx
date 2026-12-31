"use client";

import { RecordAccessContext } from "./RecordMessageComposer";
import Select from "@/components/ui/SceToolbarSelect";
import { useId, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

export type CheckRecordMessages = () => Promise<"changed" | "unchanged" | "stopped" | "retry">;

type Row = { id: string; address?: string | null; incoming: boolean; hasFiles: boolean; content: ReactNode };
const views = [
  ["all", "Alle"], ["incoming", "Eingang"], ["outgoing", "Ausgang"], ["files", "Mit Anhang"],
] as const;
type View = typeof views[number][0];
const control = "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-2 py-2 sm:px-3 text-sm font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]";

/** Filter only the authorized page. Keep message bodies and attachment
 * rendering in server slots. A manual refresh reuses route authorization. */
export function RecordTimelineView({ rows, navigation, latest, checkMessages, adaptive = false }: {
  adaptive?: boolean; rows: Row[]; navigation: ReactNode; latest: boolean; checkMessages?: CheckRecordMessages;
}) {
  const closeAccess = useContext(RecordAccessContext);
  const [view,setView] = useState<View>("all");
  const addressId = useId();
  const [address,setAddress] = useState("");
  const [pending,startTransition] = useTransition();
  const router = useRouter();
  const surface = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState<boolean | null>(null);
  const [checkState, setCheckState] = useState<"ready" | "retry" | "stopped">("ready");
  const stopped = checkState === "stopped";
  const active = latest && !!checkMessages && !paused && !stopped;
  const checking = useRef(false);
  const lastMessage = useRef<HTMLDivElement>(null);
  // Local comparison only. The parent remounts per record and cursor.
  // Never store read receipts or mark unrelated messages as read.
  const [known, setKnown] = useState(() => new Set(rows.map(row => row.id)));
  const additions = latest ? rows.filter(row => row.incoming && !known.has(row.id)) : [];
  const jump = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!jump.current) return;
    const target = list.current?.children.item(rows.findIndex(row => row.id === jump.current));
    jump.current = null;
    if (target instanceof HTMLElement) {
      target.focus({preventScroll:true});
      target.scrollIntoView({block:"start",behavior:"instant"});
    }
  }, [known, rows]);
  // Opt-in adapter for the latest page only. Wait for the conversation to
  // be visible. Never replace the current filter, move focus or mark read.
  useEffect(() => {
    const element = surface.current;
    if (!active || !checkMessages || !element || pending) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!window.IntersectionObserver) {
      setCheckState("stopped");
      return;
    }
    if (paused === null && connection?.saveData) {
      setPaused(true);
      return;
    }
    let visible = false;
    let disposed = false;
    let timer: number | undefined;
    let delay = 20_000;
    let quietChecks = 0;
    const eligible = () => !disposed && visible && document.visibilityState === "visible" &&
      navigator.onLine && document.hasFocus();
    const schedule = () => {
      window.clearTimeout(timer);
      if (eligible()) timer = window.setTimeout(check, delay);
    };
    async function check() {
      if (!eligible() || !checkMessages) return;
      if (checking.current) return schedule();
      checking.current = true;
      let result: Awaited<ReturnType<CheckRecordMessages>>;
      try {
        result = await checkMessages();
      } catch {
        result = "retry";
      } finally {
        checking.current = false;
      }
      if (result === "stopped") {
        // Pausing updates during a check must not suppress a real denial.
        closeAccess?.();
        if (!disposed) setCheckState("stopped");
        return;
      }
      if (disposed || !eligible()) return;
      if (result === "retry") {
        setCheckState("retry");
        delay = Math.min(delay * 2, 120_000);
      } else {
        setCheckState("ready");
        quietChecks = result === "unchanged" ? quietChecks + 1 : 0;
        delay = adaptive && quietChecks >= 3 ? 60_000 : 20_000;
        if (result === "changed") startTransition(() => router.refresh());
      }
      schedule();
    }
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1]?.isIntersecting ?? false;
      schedule();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", schedule);
    const events = ["focus", "blur", "online", "offline"] as const;
    events.forEach(event => window.addEventListener(event, schedule));
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      events.forEach(event => window.removeEventListener(event, schedule));
    };
  }, [active, adaptive, checkMessages, closeAccess, paused, pending, router, rows]);

  // Never put a correspondent in a URL or reuse a delivery address as
  // authorization. A refreshed page can lose the selected correspondent.
  const addresses = new Map<string,number>();
  const counts = {all:0, incoming:0, outgoing:0, files:0};
  const visible = rows.filter(row => {
    if (row.address) addresses.set(row.address,(addresses.get(row.address)??0)+1);
    if (address && row.address !== address) return false;
    counts.all++;
    const direction = row.incoming ? "incoming" : "outgoing";
    counts[direction]++;
    if (row.hasFiles) counts.files++;
    return view === "all" || view === direction || (view === "files" && row.hasFiles);
  });
  const missingAddress = !!address && !addresses.has(address);
  // Once a refresh moves the last matching row off this page, forget the
  // address. Never silently broaden the view or resurrect an old filter.
  if (missingAddress && address !== "-") setAddress("-");
  return <div ref={surface} className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 tabIndex={-1} id={addressId+"-heading"} className="font-medium text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">Nachrichten auf diesem Profil</h3>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {navigation}
        {latest && checkMessages && !stopped && <button type="button" aria-pressed={active}
          aria-label="Automatisch aktualisieren" className={control+" min-w-0 max-w-full whitespace-normal [overflow-wrap:anywhere] forced-colors:aria-pressed:outline"}
          onClick={() => setPaused(active)}>
          <span aria-hidden="true" className={"flex h-4 w-7 shrink-0 items-center rounded-full border p-0.5 "+
            (active ? "justify-end border-[var(--sce-primary)] bg-[var(--sce-primary)] text-white" : "justify-start border-current")}>
            <span className="size-2.5 rounded-full bg-current forced-colors:bg-[ButtonText]" />
          </span>
          Automatisch
        </button>}
        {latest && <button type="button" className={control} aria-disabled={pending}
          onClick={()=>{if (!pending) startTransition(()=>router.refresh())}}>
          Aktualisieren
        </button>}
      </div>
    </div>
    {(addresses.size>1 || address) && <div className="flex min-w-0 flex-wrap items-center gap-2">
      <label htmlFor={addressId} className="text-sm font-medium text-[var(--foreground)]">Verlauf nach Adresse filtern</label>
      <Select id={addressId}
        wrapperClassName="min-w-0 max-w-full flex-1 basis-52 sm:max-w-sm"
        className="w-full min-h-11 max-w-full truncate pr-9! lg:w-full focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
        value={address} onChange={event=>setAddress(event.target.value)}>
        <option value="">Alle Adressen</option>
        {missingAddress&&<option disabled value={address}>Nicht mehr auf dieser Seite</option>}
        {Array.from(addresses,([email,count])=><option key={email} value={email}>{email} ({count})</option>)}
      </Select>
      {address && <button type="button" className={control+" max-w-full [overflow-wrap:anywhere]"} onClick={()=>{
        setAddress("");setView("all");
        document.getElementById(addresses.size>1?addressId:addressId+"-heading")?.focus();
      }}>Filter zurücksetzen</button>}
    </div>}
    {(rows.length>1 || view!=="all") && <div role="group" aria-label="Nachrichten dieser Seite filtern"
      className="grid min-w-0 grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
      {views.map(([key,label]) => <button key={key} type="button" aria-label={label} aria-pressed={key===view} aria-describedby={addressId+"-count-"+key}
        onClick={()=>setView(key)} className={control+" [overflow-wrap:anywhere] aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-[var(--surface-2)] aria-pressed:font-bold forced-colors:aria-pressed:outline"}>
        {label} <span aria-hidden="true" className="text-xs tabular-nums">{counts[key]}</span><span className="sr-only" id={addressId+"-count-"+key}>{counts[key]===1?"1 Nachricht":counts[key]+" Nachrichten"}</span>
      </button>)}
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
    <p role="status" aria-atomic="true" className="text-xs text-[var(--text-2)]">
      {pending ? "Verlauf wird aktualisiert …" : !rows.length ? "Noch keine Nachrichten auf diesem Profil." :
        visible.length ? visible.length+" von "+rows.length+" auf dieser Seite · Älteste zuerst" :
        address ? "Keine Treffer für diese Auswahl. Filter zurücksetzen, um alle Nachrichten dieser Seite zu sehen." :
        "Keine Treffer auf dieser Seite. Wähle «Alle», um den gesamten Abschnitt zu sehen."}
      {stopped && <span className="block">Automatische Aktualisierung nicht verfügbar. Bitte manuell aktualisieren.</span>}
      {active && checkState === "retry" && <span className="block">Verbindung unterbrochen. Nächster Versuch folgt.</span>}
      {!pending && additions.length > 0 && <span className="mt-1 block font-semibold text-[var(--foreground)]">
        {additions.length === 1 ? "Eine neue Antwort" : additions.length+" neue Antworten"} auf dieser Seite.
      </span>}
    </p>
    {additions.length > 0 && <button type="button" className={control}
      onClick={() => {
        jump.current = additions[0]!.id;
        setView("all");
        setAddress("");
        setKnown(new Set(rows.map(row => row.id)));
      }}>{additions.length === 1 ? "Neue Antwort anzeigen" : "Zur ersten neuen Antwort"}</button>}
    {visible.length>3 && <button type="button" className={control} onClick={()=>{
      lastMessage.current?.focus({preventScroll:true});
      lastMessage.current?.scrollIntoView({block:"start",behavior:"instant"});
    }}>Zur letzten Nachricht</button>}
    </div>
    <div ref={list} className="min-w-0 space-y-3" aria-busy={pending}>
      {visible.map((row,index)=><div key={row.id}
        ref={index===visible.length-1 && visible.length>3 ? lastMessage : undefined}
        tabIndex={-1}
        className="min-w-0 scroll-mt-24 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
        {row.content}
      </div>)}
    </div>
  </div>;
}
