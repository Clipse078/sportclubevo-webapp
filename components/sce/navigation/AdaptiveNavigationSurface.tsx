"use client";

import {memo,useCallback,useEffect,useId,useLayoutEffect,useRef,useState,useSyncExternalStore,type ReactNode} from "react";
import {ArrowLeftRight,ChevronDown,ChevronRight,PanelLeftClose,PanelLeftOpen,X} from "lucide-react";
import {CopperGlyph,isCopperIconName} from "@/components/design-system/icons/CopperGlyph";
import Link from "@/components/sce/navigation/IntentLink";
import {isModuleLocalChildPrimaryActive,type ActiveAppNavigation} from "@/lib/nav/app-navigation-model";
import type {NavigationDomain} from "@/lib/nav/app-navigation-domains";
import {adaptiveEntryActive,personalShortcutActive,type AdaptiveGroup,type adaptiveClubNavigation} from "@/lib/nav/adaptive-club-navigation";

export type AdaptiveLabels={navigation:string;areas:string;expand:string;collapse:string;dashboard:string;overview:string;personal:string;tasks:string;planning:string;more:string;mobile:string;close:string;submenu:string};
type Props={
  navigation:ReturnType<typeof adaptiveClubNavigation>; active:ActiveAppNavigation; pathname:string; search:URLSearchParams;
  resolveHref:(href:string)=>string; domainLabel:(domain:NavigationDomain)=>string; labels:AdaptiveLabels;
  moreOpen:boolean; onMoreChange:(open:boolean)=>void;
  renderHeader?:(rail:{compact:boolean;expand:()=>void;sidebarId:string})=>ReactNode;
};
const Icon=memo(function Icon({name}:{name:string}){return <CopperGlyph name={isCopperIconName(name)?name:"more"} size={20}/>;});
const media="(min-width: 1200px)";
function subscribe(callback:()=>void){
  const match=window.matchMedia(media);match.addEventListener("change",callback);
  return ()=>match.removeEventListener("change",callback);
}
const wideSnapshot=()=>window.matchMedia(media).matches;
const serverWide=()=>true;
const railMedia="(min-width: 768px)";
function subscribeRail(callback:()=>void){
  const match=window.matchMedia(railMedia);match.addEventListener("change",callback);
  return ()=>match.removeEventListener("change",callback);
}
const railSnapshot=()=>window.matchMedia(railMedia).matches;
const current=(active:boolean)=>active?"page" as const:undefined;
function useOpenGroups(initial:string|null,route:string) {
  const [open,setOpen]=useState<string[]>(initial?[initial]:[]);
  // A new deep link reveals its active branch, without closing other groups.
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect -- preserve the route's disclosure across subsequent navigations
    if(initial)setOpen(previous=>previous.includes(initial)?previous:[...previous,initial]);
  },[initial,route]);
  function toggle(key:string,force=false){setOpen(previous=>force?previous.includes(key)?previous:[...previous,key]:
    previous.includes(key)?previous.filter(value=>value!==key):[...previous,key]);}
  return {open,toggle};
}

const noAction=()=>{};
const NavigationTree=memo(function NavigationTree({navigation,active,pathname,search,resolveHref,domainLabel,labels,compact,onExpand,onNavigate,mobile=false,visible=true}:
  Pick<Props,"navigation"|"active"|"pathname"|"search"|"resolveHref"|"domainLabel"|"labels">&{compact:boolean;onExpand:()=>void;onNavigate:()=>void;mobile?:boolean;visible?:boolean}){
  const id=useId(), personalActive=personalShortcutActive(pathname,search,navigation.personal);
  const activeDomain=personalActive||active.activeDomainId==="dashboard"?null:active.activeDomainId;
  const route=pathname+"?"+search.toString();
  const domains=useOpenGroups(activeDomain,route);
  const activeGroup=navigation.groups.find(group=>group.domain.id===active.activeDomainId);
  const activeEntry=activeGroup?activeGroup.entries.find(entry=>adaptiveEntryActive(pathname,search,active,activeGroup,entry,navigation.personal)&&
    entry.links.some(link=>link.key===active.activeChildKey||link.key===active.activeDestinationKey)):undefined;
  const autoEntry=activeGroup&&activeEntry?activeGroup.domain.id+":"+activeEntry.key:null;
  const subgroups=useOpenGroups(autoEntry,route);
  // Keep disclosure state across viewport changes, but do not retain a second
  // permission-derived link tree in the phone DOM once the viewport is known.
  if(!visible)return null;
  const desktopShortcuts=navigation.shortcuts.filter(item=>item.key!=="planning"&&(item.key!=="personal"||navigation.personal));
  function groupActive(group:AdaptiveGroup){return group.domain.id===activeDomain}
  return <nav aria-label={mobile?labels.navigation:labels.areas} className="sce-adaptive-tree">
    {!mobile&&<ul className="sce-adaptive-shortcuts">{desktopShortcuts.map(item=>{
      const selected=item.key==="dashboard"?active.activeDomainId==="dashboard":personalActive;
      return <li key={item.key}><Link href={resolveHref(item.href)} aria-current={current(selected)}
        className="sce-adaptive-row" title={item.key==="dashboard"?labels.dashboard:labels.personal}
        aria-label={item.key==="dashboard"?labels.dashboard:labels.personal} onClick={onNavigate}>
        <Icon name={item.icon}/><span className="sce-adaptive-label">{item.key==="dashboard"?labels.dashboard:labels.personal}</span>
      </Link></li>;
    })}</ul>}
    {navigation.groups.length>0&&<><p className="sce-adaptive-section-label">{labels.areas}</p>
      <ul className="sce-adaptive-groups">{navigation.groups.map(group=>{
        const domain=group.domain,expanded=!compact&&domains.open.includes(domain.id);
        const panelId=id+"-"+domain.id;
        return <li key={domain.id}>
          <button type="button" className="sce-adaptive-row" data-active={groupActive(group)||undefined}
            aria-expanded={expanded} aria-controls={panelId} aria-label={domainLabel(domain)} title={domainLabel(domain)}
            onClick={()=>{if(compact)onExpand();domains.toggle(domain.id,compact)}}>
            <Icon name={domain.l1SceIconKey}/><span className="sce-adaptive-label">{domainLabel(domain)}</span>
            <span className="sce-adaptive-chevron">{expanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</span>
          </button>
          <ul id={panelId} hidden={!expanded} className="sce-adaptive-entries">
            {expanded&&group.entries.map(entry=>{
              const key=domain.id+":"+entry.key,entryId=id+"-"+key;
              const selected=adaptiveEntryActive(pathname,search,active,group,entry,navigation.personal);
              const childMatches=entry.links.some(link=>link.key===active.activeChildKey||link.key===active.activeDestinationKey);
              const open=subgroups.open.includes(key);
              return <li key={key}>
                <div className="sce-adaptive-entry-line" data-active={selected||undefined}>
                  <Link className="sce-adaptive-entry" href={resolveHref(entry.href)}
                    aria-current={selected?(childMatches?(open?undefined:"location"):current(true)):undefined} onClick={onNavigate}>{entry.label}</Link>
                  {!!entry.links.length&&<button type="button" className="sce-adaptive-sub-toggle"
                    aria-label={entry.label+" · "+labels.submenu} aria-expanded={open} aria-controls={entryId}
                    onClick={()=>subgroups.toggle(key)}>
                    {open?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
                  </button>}
                </div>
                <ul id={entryId} hidden={!open} className="sce-adaptive-leaves">
                  {open&&entry.links.map(link=><li key={link.href}><Link href={resolveHref(link.href)} className="sce-adaptive-entry"
                    aria-current={current(selected&&isModuleLocalChildPrimaryActive(pathname,link,entry.links,active.activeChildKey,search))}
                    onClick={onNavigate}>{link.label}</Link></li>)}
                </ul>
              </li>;
            })}
          </ul>
        </li>;
      })}</ul>
    </>}
  </nav>;
});

const preferenceKey = "sce.navigation.layout.v1";
const bound = (value:number) => Math.max(236, Math.min(440, Math.round(value)));

function listenResize(notify:()=>void) {
  window.addEventListener("resize",notify);
  return ()=>window.removeEventListener("resize",notify);
}
const maxWidth=()=>Math.min(440, Math.max(252,window.innerWidth-516));
const watchPreference=(notify:()=>void)=>{
  window.addEventListener("storage",notify);
  return ()=>window.removeEventListener("storage",notify);
};
function readPreference(key:string) {
  try{return localStorage.getItem(preferenceKey+key);}catch{return null;}
}
const savedSide=()=>readPreference(".side")==="right";
const savedWidth=()=>{
  const n=Number(readPreference(".width"));
  return n>=236 && n<=440 ? bound(n) : 252;
};
const noResizeSubscription=()=>()=>{};
const defaultMaxWidth=()=>440;
function SidebarSize({sidebarId,right,visible}:{sidebarId:string;right:boolean;visible:boolean}) {
  const drag = useRef<{id:number;start:number;width:number}|null>(null);
  const max=useSyncExternalStore(visible?listenResize:noResizeSubscription,visible?maxWidth:defaultMaxWidth,defaultMaxWidth);
  const initialWidth=useSyncExternalStore(watchPreference,savedWidth,()=>252);
  const [customWidth,setWidth]=useState<number|null>(null);
  const width=customWidth??initialWidth;
  function update(next:number,save:boolean) {
    const value = Math.min(max,bound(next));
    setWidth(value);
    if(save)try{localStorage.setItem(preferenceKey+".width",String(value));}catch{/* session only */}
  }
  useEffect(()=>{
    // The desktop-only width variable is inherited by the entire document.
    // Do not write it or subscribe to keyboard/viewport resize on phones.
    if(!visible)return;
    document.documentElement.style.setProperty("--sce-user-rail-width",width+"px");
  },[width,visible]);
  useEffect(()=>{
    if(!visible){drag.current=null;return;}
    return ()=>{document.documentElement.style.removeProperty("--sce-user-rail-width");};
  },[visible]);
  // Keep the in-session preference (even when localStorage is unavailable),
  // but no hidden focusable separator or unnecessary DOM on phones.
  if(!visible)return null;
  const actual = Math.min(max,width);
  return <div className="sce-rail-resize" role="separator" aria-orientation="vertical" tabIndex={0}
    aria-controls={sidebarId} aria-label="Navigationsbreite" aria-valuemin={236} aria-valuemax={max}
    aria-valuenow={actual} aria-valuetext={actual+" Pixel"} title="Ziehen zum Anpassen · Doppelklick zum Zurücksetzen"
    onPointerDown={e=>{
      if (e.button!==0 || !e.isPrimary) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={id:e.pointerId,start:e.clientX,width:actual};
    }}
    onPointerMove={e=>{
      const d=drag.current;
      if(d?.id===e.pointerId) update(d.width+(right?-1:1)*(e.clientX-d.start),false);
    }}
    onPointerUp={e=>{
      const d=drag.current;
      if(d?.id!==e.pointerId)return;
      drag.current=null;
      update(d.width+(right?-1:1)*(e.clientX-d.start),true);
    }}
    onLostPointerCapture={()=>{if(drag.current)update(drag.current.width,false);drag.current=null;}}
    onDoubleClick={()=>update(252,true)}
    onKeyDown={e=>{
      const step=(e.shiftKey?32:8)*(right?-1:1);
      const values:Record<string,number>={ArrowLeft:actual-step,ArrowRight:actual+step,Home:236,End:max,Enter:252};
      if(Object.hasOwn(values,e.key)){e.preventDefault();update(values[e.key],true);}
    }}/>;
}

export function AdaptiveNavigationSurface(props:Props){
  const {navigation,active,pathname,search,resolveHref,labels,moreOpen,onMoreChange}=props;
  const wide=useSyncExternalStore(subscribe,wideSnapshot,serverWide);
  // SSR still renders the complete desktop/tablet rail. The responsive CSS
  // hides it on phones before hydration; afterwards omit its unused DOM.
  const railVisible=useSyncExternalStore(subscribeRail,railSnapshot,serverWide);
  const [mode,setMode]=useState<"auto"|"expanded"|"collapsed"|"header-expanded">("auto");
  const routeKey=pathname+"?"+search.toString();
  const [retainedMoreRoute,setRetainedMoreRoute]=useState<string|null>(null);
  // Only keep the already-authorized local tree after explicit opening, on this
  // same route. Navigation discards it, and the current projection always wins.
  if(retainedMoreRoute!==null&&retainedMoreRoute!==routeKey)setRetainedMoreRoute(null);
  const keepMore=moreOpen||retainedMoreRoute===routeKey;
  const initialSide=useSyncExternalStore(watchPreference,savedSide,()=>false);
  const [customSide,setRight]=useState<boolean|null>(null);
  const right=customSide??initialSide;
  const dockLabel=right?"Navigation nach links verschieben":"Navigation nach rechts verschieben";
  const compact=mode==="collapsed"||(mode==="auto"&&!wide);
  const aside=useRef<HTMLElement>(null),more=useRef<HTMLButtonElement>(null),close=useRef<HTMLButtonElement>(null);
  const drawerId=useId(),sidebarId=useId();
  const restoreMoreFocus=useRef(false);
  const closeMore=useCallback((restore=true)=>{
    restoreMoreFocus.current=restore;
    onMoreChange(false);
  },[onMoreChange]);
  useEffect(()=>{
    if(mode==="header-expanded"){
      aside.current?.querySelector<HTMLButtonElement>(".sce-adaptive-toggle")?.focus({preventScroll:true});
    }
  },[mode]);
  function expandFromHeader(){setMode("header-expanded");}
  useEffect(()=>{
    const chrome=aside.current?.closest(".sce-authenticated-sticky-shell-chrome");
    if(!chrome)return;
    const sync=()=>aside.current?.parentElement?.style.setProperty("--sce-adaptive-chrome-height",chrome.getBoundingClientRect().height+"px");
    sync();
    if(typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(sync);observer.observe(chrome);return()=>observer.disconnect();
  },[]);
  // The one mounted club navigation owns the mobile document scroll lock.
  // Set/clear before paint (including route, resize and unmount cleanup);
  // avoid a document-wide relational selector on every phone DOM mutation.
  useLayoutEffect(()=>{
    if(!moreOpen){
      // The previous effect has removed the scroll lock and React has made
      // the panel inert. Restore focus only after that committed state.
      if(restoreMoreFocus.current){
        restoreMoreFocus.current=false;
        more.current?.focus({preventScroll:true});
      }
      return;
    }
    const root=document.documentElement;
    root.setAttribute("data-sce-adaptive-more-open","true");
    close.current?.focus({preventScroll:true});
    return ()=>root.removeAttribute("data-sce-adaptive-more-open");
  },[moreOpen]);
  // The full-screen More page may move focus to persistent mobile tabs or
  // header controls. Escape must still close it and return to its trigger.
  // A foreground modal owns its own Escape handling.
  useEffect(()=>{
    if(!moreOpen)return;
    const dismiss=(event:KeyboardEvent)=>{
      if(event.key!=="Escape"||event.defaultPrevented||event.isComposing||
        document.querySelector('dialog[open], [aria-modal="true"]'))return;
      event.preventDefault();
      closeMore();
    };
    window.addEventListener("keydown",dismiss);
    return()=>window.removeEventListener("keydown",dismiss);
  },[moreOpen,closeMore]);
  // More is a phone-only surface. Crossing into the tablet/desktop layout
  // must dismiss it rather than reopening an abandoned drawer on return.
  useEffect(()=>{
    if(!moreOpen)return;
    const breakpoint=window.matchMedia("(min-width: 768px)");
    const onResize=(event:MediaQueryListEvent)=>{
      if(!event.matches)return;
      // Chromium may blur a control as soon as its mobile-only ancestor is
      // hidden by the media query, before delivering the change event.
      // Restore navigation focus from that fallback body, but do not steal
      // focus from an unrelated visible header control.
      const focused=document.activeElement;
      const restoreFocus=focused===document.body||focused===null||
        Boolean(close.current?.closest("section")?.contains(focused)||focused===more.current);
      setRetainedMoreRoute(null);
      closeMore(false);
      if(restoreFocus)aside.current?.querySelector<HTMLButtonElement>(".sce-adaptive-toggle")?.focus();
    };
    breakpoint.addEventListener("change",onResize);
    return()=>breakpoint.removeEventListener("change",onResize);
  },[moreOpen,closeMore]);
  const expandTree=useCallback(()=>setMode("expanded"),[]);
  const navigateMore=useCallback(()=>{setRetainedMoreRoute(null);closeMore(false)},[closeMore]);
  const openMore=()=>{setRetainedMoreRoute(routeKey);onMoreChange(true);};
  // A More state change must not re-render the hidden desktop tree and its
  // permission-derived links. Keep only the tree's actual inputs here.
  const treeProps={navigation,active,pathname,search,resolveHref,domainLabel:props.domainLabel,labels};
  const personalActive=personalShortcutActive(pathname,search,navigation.personal);
  const tasksActive=Boolean(active.activeDestinationKey==="aufgaben"&&navigation.shortcuts.some(item=>item.key==="personal"));
  const focusNav=active.activeDomainId==="dashboard"||active.activeDomainId==="planning"||tasksActive;
  return <>{props.renderHeader?.({compact,expand:expandFromHeader,sidebarId})}<div className="sce-adaptive-navigation" data-dock={right?"right":"left"} data-mode={mode==="header-expanded"?"expanded":mode} data-more-open={moreOpen?"true":"false"}>
    <aside key="persistent-sidebar" id={sidebarId} className="sce-adaptive-sidebar" ref={aside} data-compact={compact?"true":"false"} aria-label={labels.navigation}>
      <div className="sce-adaptive-sidebar-heading">
        <span className="sce-adaptive-label">{labels.navigation}</span>
        {!compact&&<button type="button" className="sce-rail-dock" title={dockLabel} aria-label={dockLabel}
          onClick={()=>{
            setRight(!right);
            try{localStorage.setItem(preferenceKey+".side",right?"left":"right");}catch{/* session only */}
          }}><ArrowLeftRight size={17} aria-hidden/></button>}
        <button type="button" className="sce-adaptive-toggle" aria-label={compact?labels.expand:labels.collapse}
          title={compact?labels.expand:labels.collapse} aria-expanded={!compact}
          onClick={()=>setMode(compact?"expanded":"collapsed")}>{compact?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}</button>
      </div>
      <NavigationTree {...treeProps} compact={compact} visible={railVisible} onExpand={expandTree} onNavigate={noAction}/>
    </aside>
    <SidebarSize sidebarId={sidebarId} right={right} visible={railVisible}/>
    {keepMore&&<section key="more-drawer" className="sce-adaptive-mobile-more" id={drawerId} aria-label={labels.navigation}
      aria-hidden={!moreOpen?true:undefined} inert={!moreOpen}
      onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();closeMore()}}}>
      <div className="sce-adaptive-mobile-heading"><h2>{labels.more}</h2>
        <button type="button" className="sce-adaptive-toggle" ref={close} aria-label={labels.close} onClick={()=>closeMore()}><X size={22}/></button>
      </div>
      <NavigationTree {...treeProps} mobile compact={false} onExpand={noAction} onNavigate={navigateMore}/>
    </section>}
    <nav key="persistent-mobile-tabs" aria-label={labels.mobile} data-sce-mobile-bottom-nav className="sce-mobile-bottom-nav sce-adaptive-mobile-tabs">
      {navigation.shortcuts.map(item=>{
        const selected=!moreOpen&&(item.key==="dashboard"?active.activeDomainId==="dashboard":
          item.key==="planning"?active.activeDomainId==="planning":tasksActive);
        return <Link key={item.key} className="sce-mobile-bottom-nav-item" aria-current={selected&&item.key==="personal"&&!personalActive&&navigation.personal?"location":current(selected)}
          href={resolveHref(item.href)} onClick={navigateMore}>
          <Icon name={item.icon}/><span>{item.key==="dashboard"?labels.overview:item.key==="planning"?labels.planning:labels.tasks}</span>
        </Link>;
      })}
      <button type="button" ref={more} className="sce-mobile-bottom-nav-item" data-active={!focusNav||moreOpen||undefined}
        aria-expanded={moreOpen} aria-controls={moreOpen?drawerId:undefined}
        onClick={()=>moreOpen?closeMore():openMore()}><Icon name="more"/><span>{labels.more}</span></button>
    </nav>
  </div></>;
}
