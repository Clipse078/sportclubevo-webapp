"use client";
import {defaultDesign,designs} from "@/lib/infoboard/display-design";

import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { SCE_FORM_CONTROL_MICRO_UX_MARKERS } from "@/lib/design-system/sce-form-control-micro-ux";
import { remember, studioFrames, studioView, type StudioView } from "@/lib/infoboard/studio-engine";
import styles from "./Studio.module.css";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  formatPreviewMoment,
  parseInfoboardPreviewMoment,
  type InfoboardPreviewScreen,
} from "@/lib/infoboard/preview-time";
import {
  Screen1Studio,
  type Screen1StudioCardRef,
} from "@/components/infoboard/studio/Screen1Studio";
import { resolveStudioPageIndex } from "@/lib/infoboard/screen1-studio-page-retention";
import type { Screen1StudioConfig } from "@/lib/infoboard/screen1-studio-types";
import type { InfoboardDisplayTheme } from "@/lib/publishing/infoboard/display-theme";
import { cn } from "@/lib/cn";

type PreviewStudioProps = {
  startEditing?:boolean;
  boards?: {slug:string;name:string;map:boolean}[];
  secondBoardId?:string;
  mapSlug?:string;
  shared?:boolean;
  management?: ReactNode;
  paired?: boolean;
  initialView?: string;
  startLive?: boolean;
  initialScreen: InfoboardPreviewScreen;
  initialDate: string;
  initialTime: string;
  initialDisplayTheme: InfoboardDisplayTheme;
  timeZone: string;
  screen1BoardId?: string | null;
  fallbackSlug?:string;
  brand?: import("../studio/DisplayStudio").ClubBrand;
  initialStudio?: Screen1StudioConfig;
  canManageStudio?: boolean;
};

const DISPLAY_THEME_OPTIONS: ReadonlyArray<{
  value: InfoboardDisplayTheme;
  label: string;
}> = [
  { value: "LIGHT", label: "Hell" },
  { value: "DARK", label: "Dunkel" },
];

const STUDIO_SOURCE = "infoboard-preview-studio";
const FRAME_SOURCE = "infoboard-preview-frame";

export function PreviewStudio({
  startEditing=false,boards,secondBoardId,mapSlug,shared=false,management,
  paired = false,
  initialView,
  startLive = false,
  initialScreen,
  initialDate,
  initialTime,
  initialDisplayTheme,
  timeZone,
  screen1BoardId = null,
  fallbackSlug,
  brand,
  initialStudio,
  canManageStudio = false,
}: PreviewStudioProps) {

  const autoRotateSwitchId = useId();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [view, setView] = useState(() => studioView(initialView, paired, initialScreen));
  const screen = view === "2" ? "2" : "1";
  const [managing, setManaging] = useState(false);
  const [wide,setWide]=useState(false);
  const [editing, setEditing] = useState(startEditing);
  const [live, setLive] = useState(startLive);
  const [past, setPast] = useState<Screen1StudioConfig[]>([]);
  const [future, setFuture] = useState<Screen1StudioConfig[]>([]);
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [displayTheme, setDisplayTheme] =
    useState<InfoboardDisplayTheme>(initialDisplayTheme);
  const [page, setPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [autoRotate, setAutoRotate] = useState(false);
  const [studioPages, setStudioPages] = useState<
    readonly (readonly Screen1StudioCardRef[])[]
  >([]);
  const [selectedCardKey, setSelectedCardKey] = useState<string | null>(null);
  const selectedCardKeyRef = useRef<string | null>(null);
  const [studio, setStudio] = useState<Screen1StudioConfig>(
    initialStudio ?? { cardOverrides: {} },
  );

  const updateSelectedCardKey = (key: string | null) => {
    selectedCardKeyRef.current = key;
    setSelectedCardKey(key);
    frameRef.current?.contentWindow?.postMessage(
      { source: STUDIO_SOURCE, type: "SET_SELECTED_KEY", selectedKey: key },
      window.location.origin,
    );
  };

  const [saved, setSaved] = useState(studio);
  const [sync,setSync]=useState(shared);
  const [savedTheme,setSavedTheme]=useState(initialDisplayTheme);
  const [refresh,setRefresh]=useState(false);
  useEffect(()=>{if(refresh){const url=new URL(window.location.href);url.searchParams.delete('displayTheme');url.searchParams.set('edit','1');window.location.replace(url.href)}},[refresh]);
  const dirty = !refresh && ( saved !== studio || sync!==shared || (editing && displayTheme!==savedTheme));
  const second=screen==="2";
  const boardId=second?secondBoardId:screen1BoardId;
  const [pending,setPending]=useState(false);
  const [failure,setFailure]=useState("");
  async function createMap(){
    setPending(true);
    try{
      const response=await fetch("/api/infoboards",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name:"Anlageplan",templateType:"ANLAGENUEBERSICHT",draft:true,subtitle:"Feldbelegung",theme:displayTheme})});
      if(!response.ok)throw new Error();
      const result=await response.json();
      navigateBoard("2",result.board.slug,true);
    }catch{setFailure("Entwurf konnte nicht erstellt werden.");setPending(false)}
  }
  function navigateBoard(next:StudioView,slug?:string,edit=false){
    const url=new URL(window.location.href);
    url.searchParams.set("screen",next);
    url.searchParams.delete("displayTheme");
    if(slug)url.searchParams.set("board",slug);else url.searchParams.delete("board");
    if(edit)url.searchParams.set("edit","1");else url.searchParams.delete("edit");
    window.location.assign(url.href);
  }
  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!live || managing) return;
    function tick() {
      if (document.hidden) return;
      const next = formatPreviewMoment(new Date(), timeZone);
      setDate(next.date);
      setTime(next.time);
    }
    tick();
    const timer = window.setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [live, managing, timeZone]);

  useEffect(() => {
    setDisplayTheme(initialDisplayTheme);
  }, [initialDisplayTheme]);

  useEffect(() => {
    function receiveFrameState(event: MessageEvent) {
      if (
        event.origin !== window.location.origin ||
        event.source !== frameRef.current?.contentWindow
      ) {
        return;
      }
      const data = event.data as
        | {
            source?: string;
            type?: string;
            page?: number;
            pageCount?: number;
            pages?: readonly (readonly Screen1StudioCardRef[])[];
          }
        | undefined;
      if (
        data?.source !== FRAME_SOURCE ||
        data.type !== "STATE" ||
        !Number.isInteger(data.page) ||
        !Number.isInteger(data.pageCount)
      ) {
        return;
      }
      const nextCount = Math.max(1, data.pageCount ?? 1);
      setPageCount(nextCount);
      const nextPages = Array.isArray(data.pages) ? data.pages : studioPages;
      if (Array.isArray(data.pages)) {
        setStudioPages(data.pages);
      }
      setPage(
        resolveStudioPageIndex({
          pages: nextPages,
          selectedKey: selectedCardKeyRef.current,
          previousPageIndex: data.page ?? 0,
        }),
      );
    }
    window.addEventListener("message", receiveFrameState);
    return () => window.removeEventListener("message", receiveFrameState);
  }, [studioPages]);

  function pushStudioToFrame(nextStudio: Screen1StudioConfig) {
    frameRef.current?.contentWindow?.postMessage(
      {
        source: STUDIO_SOURCE,
        type: "SET_STUDIO",
        studio: nextStudio,
        selectedKey: selectedCardKeyRef.current,
      },
      window.location.origin,
    );
  }

  function handleStudioChange(nextStudio: Screen1StudioConfig) {
    setPast(remember(past, studio));
    setFuture([]);
    setStudio(nextStudio);
    pushStudioToFrame(nextStudio);
  }

  function restore(redo: boolean) {
    const stack = redo ? future : past;
    const next = stack.at(-1);
    if (!next) return;
    setPast(redo ? remember(past, studio) : past.slice(0, -1));
    setFuture(redo ? future.slice(0, -1) : remember(future, studio));
    setStudio(next);
    pushStudioToFrame(next);
  }

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("screen", view);
    url.searchParams.delete("edit");
    url.searchParams.set("displayTheme", displayTheme);
    if (live) {
      url.searchParams.delete("date");
      url.searchParams.delete("time");
    } else {
      url.searchParams.set("date", date);
      url.searchParams.set("time", time);
    }
    if (url.href !== window.location.href) window.history.replaceState(null, "", url);
  }, [view, date, time, displayTheme, live]);

  function selectDisplayTheme(nextTheme: InfoboardDisplayTheme) {
    if (nextTheme === displayTheme) return;
    setDisplayTheme(nextTheme);

  }

  function applyMoment(nextDate: string, nextTime: string) {
    if (!nextDate || !nextTime) return;
    const parsed = parseInfoboardPreviewMoment({ date: nextDate, time: nextTime }, timeZone);
    if (parsed.date !== nextDate || parsed.time !== nextTime) return;
    setLive(false);
    setDate(nextDate);
    setTime(nextTime);
    setPage(0);
    setPageCount(1);
    setSelectedCardKey(null);
    selectedCardKeyRef.current = null;

  }

  function shiftMinutes(minutes: number) {
    const current = parseInfoboardPreviewMoment(
      { screen, date, time },
      timeZone,
    ).now;
    const shifted = new Date(current.getTime() + minutes * 60_000);
    const next = formatPreviewMoment(shifted, timeZone);
    applyMoment(next.date, next.time);
  }

  function resetToNow() {
    const next = formatPreviewMoment(new Date(), timeZone);
    applyMoment(next.date, next.time);
    setLive(true);
  }

  function selectScreen(next: StudioView) {
    if(boards && next!==view){navigateBoard(next,next==="2"?mapSlug:fallbackSlug);return}
    setView(next);
    setEditing(false);
    if (next === "2") updateSelectedCardKey(null);
  }

  function requestPage(nextPage: number) {
    const safePage = Math.min(Math.max(0, nextPage), pageCount - 1);
    frameRef.current?.contentWindow?.postMessage(
      { source: STUDIO_SOURCE, type: "SET_PAGE", page: safePage },
      window.location.origin,
    );
  }

  const frames = studioFrames(view, date, time, displayTheme, autoRotate);
  const showEditor = editing && boardId != null && canManageStudio;
  return (
    <section className={styles.studio}>
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="group" aria-label="Ansicht">
          {([...(paired ? ["both"] : []), "1", "2"] as StudioView[]).map(id => (
            <button key={id} type="button" aria-pressed={!managing && view === id}
              onClick={() => { setManaging(false); selectScreen(id); }}>
              {id === "both" ? "Beide Anzeigen" : id === "1" ? "Tagesplan" : paired ? "Anlageplan" : "Anzeige 2"}
            </button>
          ))}
        </div>
        <div className={styles.actions}>
          {dirty && <span role="status">Ungespeichert</span>}
          {boards && boards.length>0 && !managing && <select className="rounded-xl border bg-transparent p-2 text-sm" aria-label="Anzeige auswählen" value={(second?mapSlug:fallbackSlug)??""} onChange={e=>{
            const item=boards.find(b=>b.slug===e.target.value);
            if(item)navigateBoard(item.map?"2":"1",item.slug)
          }}><option disabled value="">Anzeige auswählen</option>{boards.map(b=><option key={b.slug} value={b.slug}>{b.name}</option>)}</select>}
          {canManageStudio && second && !boardId && !managing && <button type="button" disabled={pending} onClick={createMap}>Anzeige 2 als Entwurf anlegen</button>}
          {failure && <span role="alert">{failure}</span>}
          {canManageStudio && boardId && !managing && (
            <button type="button" aria-expanded={editing} onClick={() => {
              if (!editing) { setView(screen); setLive(false); }
              setWide(false);setEditing(!editing);
            }}>{editing ? "Schliessen" : second?"Anlageplan bearbeiten":"Tagesplan bearbeiten"}</button>
          )}
          {management && <button type="button" aria-pressed={managing} onClick={() => setManaging(!managing)}>
            {managing ? "Zum Studio" : "Anzeigen verwalten"}
          </button>}
        </div>
      </div>
      {managing ? management : <>
      <div className={styles.moment} title={timeZone}>
        <button type="button" aria-pressed={live} onClick={() => live ? setLive(false) : resetToNow()}>
          {live ? "Jetzt · Zeit anhalten" : "Simulation · Zurück zu jetzt"}
        </button>
        {<div className="grid gap-1 text-xs font-medium text-[var(--muted)]">
          {second?"Anlageplan":"Tagesplan"}
          <div
            role="radiogroup"
            aria-label="Darstellung"
            data-testid="preview-display-theme"
            className="inline-flex max-w-full flex-wrap items-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1"
          >
            {DISPLAY_THEME_OPTIONS.map((option) => {
              const isActive = option.value === displayTheme;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  data-testid={`preview-display-theme-${option.value.toLowerCase()}`}
                  onClick={() => selectDisplayTheme(option.value)}
                  className={cn(
                    "min-h-11 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                    isActive
                      ? "bg-[var(--sce-primary)] text-white shadow-sm"
                      : "text-[var(--muted)] hover:text-[var(--foreground)]",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>}

        <label className="grid min-w-0 max-w-full gap-1 text-xs font-medium text-[var(--muted)]">
          Datum
          <input
            aria-label="Datum"
            type="date"
            value={date}
            onChange={(event) => applyMoment(event.target.value, time)}
            className="min-h-11 min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)]"
          />
        </label>

        <label className="grid min-w-0 max-w-full gap-1 text-xs font-medium text-[var(--muted)]">
          Zeit
          <SceClockField
            aria-label="Zeit"
            value={time}
            onChange={(clockText) => applyMoment(date, clockText)}
            className="min-h-11 min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)]"
          />
        </label>

        <div className="flex flex-wrap gap-1.5" aria-label="Schnelle Zeitanpassung">
          {[
            [-30, "−30 min"],
            [-15, "−15 min"],
            [15, "+15 min"],
            [30, "+30 min"],
          ].map(([minutes, label]) => (
            <button
              key={minutes}
              type="button"
              onClick={() => shiftMinutes(Number(minutes))}
              className="min-h-11 min-w-0 max-w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)]"
            >
              {label}
            </button>
          ))}
        </div>



        <span className="ml-auto pb-2 text-xs text-[var(--muted)]">
          {timeZone}
        </span>
      </div>

      <div className={showEditor && !wide ? styles.edit : styles.viewer}>
        <div className={frames.length === 2 ? styles.pair : styles.single}>
          {frames.map(frame => (
            <div key={frame.screen} className={styles.board}>
              <iframe
                ref={frame.screen === screen ? frameRef : undefined}
                key={frame.src}
                src={frame.screen==="1" ? frame.src+(fallbackSlug?"&board="+encodeURIComponent(fallbackSlug):"")+(showEditor?"&example=1":"") : frame.src+(mapSlug?"&board="+encodeURIComponent(mapSlug):"")+(view==="both"?"":"&theme2="+displayTheme)}
                title={frame.screen === "1" ? "Vorschau Tagesplan" : paired ? "Vorschau Anlageplan" : "Vorschau Anzeige 2"}
                onLoad={() => {
                  if (frame.screen === screen && view!=="both") pushStudioToFrame(studio);
                }}
              />
              <div className={styles.caption}>
                <strong>{frame.screen === "1" ? "01 · Tagesplan" : paired ? "02 · Anlageplan" : "02 · Anzeige"}</strong>
                {showEditor && <span aria-live="polite">{displayTheme==="LIGHT"?"09 Daylight":"01 Midnight"} · {designs[(studio.design??defaultDesign).id]}</span>}
                {showEditor && <button type="button" aria-expanded={!wide} onClick={()=>setWide(!wide)}>{wide?"Editor einblenden":"Grosse Vorschau"}</button>}
                {paired && <button type="button" onClick={() => selectScreen(view === "both" ? frame.screen : "both")}>
                  {view === "both" ? "Vergrössern" : "Beide anzeigen"}
                </button>}
              </div>
            </div>
          ))}
        </div>
        {showEditor && boardId && <div className={styles.inspector} style={wide?{display:"none"}:undefined}>
          <div className={styles.actions}>
            <button type="button" disabled={!past.length} onClick={() => restore(false)}>Rückgängig</button>
            <button type="button" disabled={!future.length} onClick={() => restore(true)}>Wiederholen</button>
          </div>
          <Screen1Studio
            onSaved={next=>{setSaved(next);setSavedTheme(displayTheme);if(sync||shared)setRefresh(true)}}
            brand={brand} light={displayTheme==="LIGHT"} boardId={boardId} mapMode={second} sync={sync} onSync={setSync} wasShared={shared}
            initialStudio={studio}
            pages={studioPages}
            selectedKey={selectedCardKey}
            onSelectKey={updateSelectedCardKey}
            onStudioChange={handleStudioChange}
          />
        </div>}
      </div>

      {screen === "1" && pageCount > 1 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Vorherige Seite"
            disabled={pageCount <= 1}
            onClick={() => requestPage((page - 1 + pageCount) % pageCount)}
            className="sce-icon-button min-h-11 min-w-11 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-0 text-center text-sm font-semibold text-[var(--foreground)]">
            Seite {page + 1} von {pageCount}
          </span>
          <button
            type="button"
            aria-label="Nächste Seite"
            disabled={pageCount <= 1}
            onClick={() => requestPage((page + 1) % pageCount)}
            className="sce-icon-button min-h-11 min-w-11 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[var(--muted)]">
            {pageCount} {pageCount === 1 ? "Seite" : "Seiten"}
          </span>
          <div
            className="inline-flex items-center gap-3"
            {...{ [SCE_FORM_CONTROL_MICRO_UX_MARKERS.BINARY_SETTING_ROW]: "true" }}
          >
            <label
              htmlFor={autoRotateSwitchId}
              className="cursor-pointer text-sm font-medium text-[var(--foreground)]"
            >
              Auto-Rotation
            </label>
            <SwitchThumb
              id={autoRotateSwitchId}
              checked={autoRotate}
              disabled={pageCount <= 1}
              onChange={setAutoRotate}
              aria-label="Auto-Rotation"
            />
          </div>
        </div>
      </div>}
      </>}
    </section>
  );
}
