"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  FloatingFocusManager, FloatingPortal, autoUpdate, flip, offset, safePolygon, shift,
  useDismiss, useFloating, useHover, useInteractions,
} from "@floating-ui/react";
import { X } from "lucide-react";
import { PersonAvatar } from "./PersonAvatar";

type Props = {
  name: string;
  club?: string;
  imageUrl?: string | null;
  role?: string;
  attendance?: string;
  contextLabel?: string;
  assignments?: readonly string[];
  /** Existing already-authorized person detail link only; never construct from a name. */
  profileHref?: string;
  layout?: "inline" | "block";
  /** Primary name action stays separate (e.g. assignment); preview avatar is its sibling. */
  primaryAction?: ReactNode;
  size?: 20 | 24 | 28 | 32 | 36 | 40 | 44;
};

const OPEN_EVENT = "sce-person-preview-open";

/** Repeat authorized fields only. The source must have resolved a stable active person.
 * Never infer a person from free text or fetch sensitive fields on hover. */
export function PersonPreview(props: Props) {
  return <Preview key={JSON.stringify([props.name, props.club, props.imageUrl, props.role, props.attendance, props.contextLabel, props.assignments, props.profileHref])} {...props} />;
}

function Preview({ name, club, imageUrl, role, attendance, contextLabel, assignments, profileHref, layout = "inline", primaryAction, size = 28 }: Props) {
  const [open, setOpen] = useState(false);
  const [focusOnOpen, setFocusOnOpen] = useState(false);
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);
  const heading = useId();
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const floatingElement = useRef<HTMLElement>(null);
  const referenceElement = useRef<HTMLElement>(null);

  function changeOpen(next: boolean, event?: Event, reason?: string) {
    if (!next && reason === "hover" && floatingElement.current?.contains(document.activeElement)) return;
    if (next) {
      window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: panel }));
      // Native dialogs occupy the top layer; a body portal would sit behind them.
      setPortalRoot(referenceElement.current?.closest<HTMLDialogElement>("dialog[open]") ?? null);
      setFocusOnOpen(reason !== "hover" && event?.type !== "mouseenter");
    }
    setOpen(next);
  }

  const { refs: { setReference, setFloating }, floatingStyles, context } = useFloating({
    open, onOpenChange: changeOpen, placement: "right-start", strategy: "fixed",
    middleware: [offset(10), flip({ padding: 12 }), shift({ padding: 12, crossAxis: true })],
    whileElementsMounted: autoUpdate,
  });
  const attachReference = useCallback((node: HTMLElement | null) => {
    referenceElement.current = node;
    setReference(node);
  }, [setReference]);
  const attachFloating = useCallback((node: HTMLElement | null) => {
    floatingElement.current = node;
    setFloating(node);
  }, [setFloating]);
  const hover = useHover(context, {
    mouseOnly: true, delay: { open: 300, close: 140 }, handleClose: safePolygon(),
  });
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, dismiss]);

  useEffect(() => {
    if (!open) return;
    function otherPreview(event: Event) {
      if ((event as CustomEvent<string>).detail !== panel) setOpen(false);
    }
    window.addEventListener(OPEN_EVENT, otherPreview);
    return () => window.removeEventListener(OPEN_EVENT, otherPreview);
  }, [open, panel]);

  const Wrapper = layout === "block" ? "div" : "span";
  const safeProfileHref = profileHref && /^\/dashboard\/persons\/[A-Za-z0-9_-]+$/.test(profileHref) ? profileHref : null;
  const currentAssignments = [...new Set(assignments?.filter(Boolean) ?? [])].slice(0, 2);
  const label = <span className="min-w-0 [overflow-wrap:anywhere]">{name}
    {role && <small className="block text-[var(--text-2)]">{role}</small>}
  </span>;
  const previewButton = <button type="button" ref={trigger}
    aria-label={`Personenkarte für ${name}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panel : undefined}
    onClick={event => { event.stopPropagation(); changeOpen(true, event.nativeEvent, "click"); }}
    className={primaryAction
      ? "inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-full print:hidden hover:bg-[var(--surface-2)] focus-visible:outline-2 max-sm:min-h-11 max-sm:min-w-11"
      : "flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-lg text-left hover:underline focus-visible:outline-2"}>
    <PersonAvatar name={name} imageUrl={imageUrl} size={size} />
    {!primaryAction && label}
  </button>;

  return <>
    {!primaryAction && <span className="hidden print:block">{label}</span>}
    <Wrapper ref={attachReference} {...getReferenceProps()}
      className={`inline-flex min-w-0 max-w-full flex-1 items-center gap-1 ${primaryAction ? "" : "print:hidden"}`}>
      {previewButton}
      {primaryAction && <Wrapper className="min-w-0 flex-1" onClick={() => setOpen(false)}>{primaryAction}</Wrapper>}
    </Wrapper>
    {open && <FloatingPortal root={portalRoot ?? undefined}>
      <FloatingFocusManager context={context} modal={false}
        initialFocus={focusOnOpen ? closeButton : -1} returnFocus={trigger}>
        <section ref={attachFloating} style={floatingStyles} {...getFloatingProps()}
          id={panel} role="dialog" aria-labelledby={heading}
          className="z-[100] max-h-[calc(100dvh-1.5rem)] w-[min(22.5rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-xl max-sm:!inset-x-3 max-sm:!bottom-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:!top-auto max-sm:!w-auto max-sm:!transform-none print:hidden">
          <button ref={closeButton} type="button" onClick={() => setOpen(false)} aria-label="Personenkarte schliessen"
            className="absolute right-1 top-1 grid size-11 place-items-center rounded-full hover:bg-[var(--surface-2)] focus-visible:outline-2">
            <X size={18} aria-hidden />
          </button>
          <div className="flex flex-wrap items-center gap-4 pr-6">
            <PersonAvatar name={name} imageUrl={imageUrl} size={96} />
            <div className="min-w-24 flex-1 [overflow-wrap:anywhere]">
              <h3 id={heading} className="text-lg font-semibold">{name}</h3>
              {club && <p className="text-sm text-[var(--text-2)]">{club}</p>}
              {contextLabel && <p className="mt-1 text-sm text-[var(--text-2)]">{contextLabel}</p>}
            </div>
          </div>
          {currentAssignments.length > 0 && <div className="mt-4 border-t border-[var(--border)] pt-3 text-sm"><p className="text-xs text-[var(--text-2)]">Aktuelle Zuordnungen</p><ul className="mt-1 space-y-1">{currentAssignments.map(item => <li key={item} className="[overflow-wrap:anywhere]">{item}</li>)}</ul></div>}
          {(role || attendance) && <dl className="mt-4 space-y-2 border-t border-[var(--border)] pt-3 text-sm">
            {role && <div><dt className="text-xs text-[var(--text-2)]">Rolle in der Sitzung</dt><dd className="[overflow-wrap:anywhere]">{role}</dd></div>}
            {attendance && <div><dt className="text-xs text-[var(--text-2)]">Teilnahme</dt><dd>{attendance}</dd></div>}
          </dl>}
          {safeProfileHref && <a href={safeProfileHref} className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] px-3 text-sm font-medium text-[var(--sce-primary)] hover:bg-[var(--surface-2)] focus-visible:outline-2">Profil öffnen</a>}
        </section>
      </FloatingFocusManager>
    </FloatingPortal>}
  </>;
}
