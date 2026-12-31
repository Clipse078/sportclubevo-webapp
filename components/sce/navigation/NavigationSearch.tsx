"use client";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { NavigationDomain } from "@/lib/nav/app-navigation-domains";

export type NavigationSearchProps = {
  domains: readonly NavigationDomain[];
  domainLabel: (d: NavigationDomain) => string;
  resolveHref: (href: string) => string;
  navigate: (href: string) => void;
  beforeOpen: () => void;
  permissionKeys?: readonly string[];
};

const SearchContent = lazy(() => import("./NavigationSearchContent").catch(() => ({
  default: function SearchUnavailable({ close }: { close: () => void }) {
    return <div className="p-5">
      <p role="alert">Die Suche konnte nicht geladen werden. Bitte Seite neu laden.</p>
      <button type="button" className="min-h-11 underline" onClick={close}>Suche schliessen</button>
    </div>;
  },
})));

export function NavigationSearch({ beforeOpen, ...props }: NavigationSearchProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.repeat || e.altKey || e.shiftKey ||
          !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      if (document.querySelector('dialog[open], [aria-modal="true"]') ||
          (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],[role="textbox"]'))) return;
      e.preventDefault();
      trigger.current?.click();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return <>
    <button type="button" ref={trigger} aria-label="Verein durchsuchen" aria-haspopup="dialog" aria-expanded={open}
      aria-keyshortcuts="Control+k Meta+k" className="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-2 min-[1840px]:h-10 min-[1840px]:w-64 min-[1840px]:justify-start min-[1840px]:rounded-xl min-[1840px]:border min-[1840px]:border-[var(--border)] min-[1840px]:px-3"
      onClick={() => {
        beforeOpen();
        setOpen(true);
        dialog.current?.showModal();
      }}><Search size={19} aria-hidden /><span className="hidden flex-1 truncate text-left text-sm min-[1840px]:block">Verein durchsuchen …</span><kbd className="hidden text-xs min-[1840px]:block">Ctrl K</kbd></button>
    <dialog ref={dialog} aria-label="Verein durchsuchen"
      onClose={() => { setOpen(false); trigger.current?.focus(); }}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}
      className="fixed inset-0 m-auto h-dvh max-h-dvh w-full max-w-none bg-[var(--surface)] p-0 text-[var(--foreground)] shadow-xl backdrop:bg-slate-950/35 sm:mt-[10dvh] sm:h-auto sm:max-h-[80dvh] sm:max-w-[min(45rem,94vw)] sm:rounded-2xl">

      {open && <Suspense fallback={<div className="p-5">
        <p role="status">Suche wird geladen …</p>
        <button type="button" className="min-h-11 underline" onClick={() => dialog.current?.close()}>Suche schliessen</button>
      </div>}>
        <SearchContent {...props} dialog={dialog} close={() => dialog.current?.close()} />
      </Suspense>}
    </dialog>
  </>;
}
