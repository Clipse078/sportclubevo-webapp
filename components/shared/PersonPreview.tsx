"use client";

import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PersonAvatar } from "./PersonAvatar";

export type PersonPreviewDetails = {
  name: string;
  club?: string;
  imageUrl?: string | null;
  role?: string;
  attendance?: string;
  contextLabel?: string;
  assignments?: readonly string[];
  /** Existing already-authorized person detail link only; never construct from a name. */
  profileHref?: string;
};
type Props = PersonPreviewDetails & {
  layout?: "inline" | "block";
  /** Primary name action stays separate (e.g. assignment); preview avatar is its sibling. */
  primaryAction?: ReactNode;
  size?: 20 | 24 | 28 | 32 | 36 | 40 | 44;
};

// Only the small trigger ships eagerly. Positioning, focus management and the
// large avatar load on deliberate intent, once, rather than on every list row.
const Overlay = lazy(() => import("./PersonPreviewOverlay").catch(() => ({
  default: function Unavailable({ onClose }: { onClose: () => void }) {
    return <button type="button" className="text-sm underline print:hidden" onClick={onClose}>
      Personenkarte konnte nicht geladen werden · Schliessen
    </button>;
  },
})));
const OPEN_EVENT = "sce-person-preview-open";

/** Repeat authorized fields only. The source must have resolved a stable active person.
 * Never infer a person from free text or fetch sensitive fields on hover. */
export function PersonPreview(props: Props) {
  return <Preview key={JSON.stringify([props.name, props.club, props.imageUrl, props.role, props.attendance, props.contextLabel, props.assignments, props.profileHref])} {...props} />;
}

function Preview({ layout = "inline", primaryAction, size = 28, ...details }: Props) {
  const { name, role, imageUrl } = details;
  const [opened, setOpened] = useState<{ anchor: HTMLElement; portalRoot: HTMLDialogElement | null; focus: boolean } | null>(null);
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const reference = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const close = useCallback(() => { clearTimer(); setOpened(null); }, [clearTimer]);
  function open(focus: boolean) {
    clearTimer();
    if (!reference.current) return;
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panel }));
    setOpened({ anchor: reference.current, portalRoot: reference.current.closest<HTMLDialogElement>("dialog[open]"), focus });
  }

  // Timers are scoped to this mounted identity. A short grace interval bridges
  // the 10px portal gap; entering the card cancels it.
  function hoverEnter() {
    clearTimer();
    if (opened || window.matchMedia?.("(hover: none)").matches) return;
    timer.current = setTimeout(() => open(false), 300);
  }
  function hoverLeave() {
    clearTimer();
    if (!opened) return;
    timer.current = setTimeout(() => {
      if (!document.getElementById(panel)?.contains(document.activeElement)) close();
    }, 220);
  }

  useEffect(() => clearTimer, [clearTimer]);
  useEffect(() => {
    if (!opened) return;
    function otherPreview(event: Event) {
      if ((event as CustomEvent<string>).detail !== panel) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      // The browser would otherwise dismiss the containing modal as well.
      if (opened?.portalRoot?.open) event.preventDefault();
      close();
    }
    function outside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (!reference.current?.contains(event.target) && !document.getElementById(panel)?.contains(event.target)) close();
    }
    window.addEventListener(OPEN_EVENT, otherPreview);
    // Also allow closing while the first intent is waiting for the chunk.
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener(OPEN_EVENT, otherPreview);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
    };
  }, [opened, panel, close]);

  const Wrapper = layout === "block" ? "div" : "span";
  const label = <span className="min-w-0 [overflow-wrap:anywhere]">{name}
    {role && <small className="block text-[var(--text-2)]">{role}</small>}
  </span>;
  const attachReference = useCallback((node: HTMLElement | null) => { reference.current = node; }, []);
  return <>
    {!primaryAction && <span className="hidden print:block">{label}</span>}
    <Wrapper ref={attachReference} onMouseEnter={hoverEnter} onMouseLeave={hoverLeave}
      className={`inline-flex min-w-0 max-w-full flex-1 items-center gap-1 ${primaryAction ? "" : "print:hidden"}`}>
      <button type="button" ref={trigger}
        aria-label={`Personenkarte für ${name}`} aria-haspopup="dialog" aria-expanded={!!opened} aria-controls={opened ? panel : undefined}
        onClick={event => { event.stopPropagation(); open(true); }}
        className={primaryAction
          ? "inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full print:hidden hover:bg-[var(--surface-2)] focus-visible:outline-2 max-sm:min-h-11 max-sm:min-w-11"
          : "flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-lg text-left hover:underline focus-visible:outline-2"}>
        <PersonAvatar name={name} imageUrl={imageUrl} size={size} />
        {!primaryAction && label}
      </button>
      {primaryAction && <Wrapper className="min-w-0 flex-1" onClick={close}>{primaryAction}</Wrapper>}
    </Wrapper>
    {opened && <Suspense fallback={<span role="status" className="sr-only">Personenkarte wird geladen</span>}>
      <Overlay key={opened.focus ? "explicit" : "hover"} {...details} panel={panel} anchor={opened.anchor} portalRoot={opened.portalRoot}
        focusOnOpen={opened.focus} trigger={trigger} onClose={close}
        onMouseEnter={clearTimer} onMouseLeave={hoverLeave} />
    </Suspense>}
  </>;
}
