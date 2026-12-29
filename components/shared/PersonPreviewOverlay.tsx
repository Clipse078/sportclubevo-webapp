"use client";

import { useCallback, useId, useRef, type RefObject } from "react";
import { FloatingFocusManager, FloatingPortal, autoUpdate, flip, offset, shift, useFloating } from "@floating-ui/react";
import { X } from "lucide-react";
import { PersonAvatar } from "./PersonAvatar";
import type { PersonPreviewDetails } from "./PersonPreview";

type Props = PersonPreviewDetails & {
  panel: string;
  anchor: HTMLElement;
  portalRoot: HTMLDialogElement | null;
  focusOnOpen: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
};

export default function PersonPreviewOverlay({
  name, club, imageUrl, role, attendance, contextLabel, assignments, profileHref,
  panel, anchor, portalRoot, focusOnOpen, trigger, onClose, onMouseEnter, onMouseLeave,
}: Props) {
  const heading = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const { refs: { setFloating }, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: next => { if (!next) onClose(); },
    elements: { reference: anchor },
    placement: "right-start", strategy: "fixed",
    middleware: [offset(10), flip({ padding: 12 }), shift({ padding: 12, crossAxis: true })],
    whileElementsMounted: autoUpdate,
  });
  const attachFloating = useCallback((node: HTMLElement | null) => setFloating(node), [setFloating]);
  const safeProfileHref = profileHref && /^\/dashboard\/persons\/[A-Za-z0-9_-]+$/.test(profileHref) ? profileHref : null;
  const currentAssignments = [...new Set(assignments?.filter(Boolean) ?? [])].slice(0, 2);
  return <FloatingPortal root={portalRoot ?? undefined}>
    <FloatingFocusManager context={context} modal={false}
      initialFocus={focusOnOpen ? closeButton : -1} returnFocus={trigger}>
      <section ref={attachFloating} style={floatingStyles} id={panel} role="dialog" aria-labelledby={heading}
        onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}
        className="z-[100] max-h-[calc(100dvh-1.5rem)] w-[min(22.5rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-[var(--foreground)] shadow-xl max-sm:!inset-x-3 max-sm:!bottom-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:!top-auto max-sm:!w-auto max-sm:!transform-none print:hidden">
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Personenkarte schliessen"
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
  </FloatingPortal>;
}
