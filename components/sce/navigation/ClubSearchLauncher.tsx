"use client";
import {useCallback,useEffect,useId,useRef,useState,useSyncExternalStore,type KeyboardEvent as ReactKey,type ComponentType} from "react";
import {NavigationSearchLauncher as CompactSearch} from "./NavigationSearchLauncher";
import {Search} from "lucide-react";
import type {NavigationSearchProps} from "./NavigationSearch";

/** Keep the universally visible search trigger cheap. The search catalogue,
 * record parsing and dialog code join the route only on a deliberate action. */
type Props = Omit<NavigationSearchProps,"initialOpen"|"inline">;
const media = "(min-width: 1024px)";
function subscribe(callback: () => void) {
  const query = window.matchMedia(media);
  query.addEventListener("change",callback);
  return () => query.removeEventListener("change",callback);
}
const desktop = () => window.matchMedia(media).matches;
const server = () => true;
export function ClubSearchLauncher(props:Props){
  const wide = useSyncExternalStore(subscribe,desktop,server);
  return wide ? <HeaderSearch {...props}/> : <CompactSearch {...props}/>;
}

function HeaderSearch(props: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const controller = useRef<{ handleKey: (event: ReactKey<HTMLInputElement>) => void; changeQuery: (value: string) => void } | null>(null);
  const [query,change] = useState("");
  const [open,setOpen] = useState(false);
  const [Loaded,setLoaded] = useState<ComponentType<NavigationSearchProps>|null>(null);
  const [error,setError] = useState(false);
  const dismiss = useCallback(() => {setOpen(false);change("");},[]);
  useEffect(() => {
    if (!open || Loaded) return;
    let current = true;
    void import("./NavigationSearch").then(({NavigationSearch}) => {
      if (current) setLoaded(() => NavigationSearch);
    }).catch(() => {if (current) setError(true);});
    return () => {current=false;};
  },[open,Loaded]);
  useEffect(() => {
    function shortcut(e:KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.repeat || e.shiftKey || e.altKey ||
          !(e.ctrlKey || e.metaKey) || e.key.toLowerCase()!=="k" ||
          document.querySelector('dialog[open], [aria-modal="true"]') ||
          (e.target instanceof Element && e.target !== input.current && e.target.closest('input,textarea,select,[contenteditable],[role="textbox"]'))) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
      setOpen(true);
    }
    function outside(e:PointerEvent) {
      if (e.target instanceof Node && !box.current?.contains(e.target)) dismiss();
    }
    window.addEventListener("keydown",shortcut);
    document.addEventListener("pointerdown",outside);
    return () => {
      window.removeEventListener("keydown",shortcut);
      document.removeEventListener("pointerdown",outside);
    };
  },[dismiss]);
  return <div ref={box} className="sce-header-search"
    onBlur={e=>{if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) dismiss();}}
    onKeyDown={e=>{
      if (e.key==="Escape" && !e.nativeEvent.isComposing) {
        e.preventDefault();
        input.current?.focus();
        dismiss();
      }
    }}>
    <label className="sce-header-field">
      <Search size={18} aria-hidden/>
      <input ref={input} role="combobox" aria-label="Verein durchsuchen" aria-keyshortcuts="Control+k Meta+k"
        aria-expanded={open&&!!Loaded} aria-controls={open&&Loaded?id:undefined} aria-autocomplete="list"
        autoComplete="off" placeholder="Verein durchsuchen …" maxLength={180} value={query}
        onFocus={()=>{setError(false);setOpen(true);}} onClick={()=>setOpen(true)}
        onChange={e=>{
          const value=e.target.value;
          if(controller.current)controller.current.changeQuery(value);else change(value);
          setOpen(true);
        }}
        onKeyDown={e=>{
          if (!open && e.key==="ArrowDown") {e.preventDefault();setOpen(true);}
          else controller.current?.handleKey(e);
        }}/>
      {!query && <kbd aria-hidden>Ctrl K</kbd>}
    </label>
    {open && (Loaded
      ? <Loaded {...props} inline={{id,query,change,dismiss,input,controller}}/>
      : <span className="sce-header-results p-4 text-sm" role="status">{error?"Suche konnte nicht geladen werden. Bitte erneut versuchen.":"Suche wird geladen …"}</span>)}
  </div>;
}
