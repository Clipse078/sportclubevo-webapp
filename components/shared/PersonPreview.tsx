"use client";

import { useId, useState } from "react";
import {
  FloatingFocusManager, FloatingPortal, autoUpdate, flip, offset, safePolygon, shift,
  useClick, useDismiss, useFloating, useHover, useInteractions, useRole,
} from "@floating-ui/react";
import { X } from "lucide-react";
import { PersonAvatar } from "./PersonAvatar";

type Props = {
  name: string;
  club: string;
  imageUrl?: string | null;
  role?: string;
  attendance?: string;
};

/** Only repeat already authorised fields. Never infer a person from a label. */
export function PersonPreview(props: Props) {
  return <Preview key={JSON.stringify(props)} {...props} />;
}

function Preview({ name, club, imageUrl, role, attendance }: Props) {
  const [open, setOpen] = useState(false);
  const heading = useId();
  const { refs, floatingStyles, context } = useFloating({
    open, onOpenChange: setOpen, placement: "right-start", strategy: "fixed",
    middleware: [offset(10), flip({ padding: 12 }), shift({ padding: 12, crossAxis: true })],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, {
    mouseOnly: true, delay: { open: 300, close: 140 }, handleClose: safePolygon(),
  });
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const dialog = useRole(context, { role: "dialog" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, click, dismiss, dialog]);
  const label = <span className="min-w-0 [overflow-wrap:anywhere]">{name}
    {role && <small className="block text-slate-600">{role}</small>}
  </span>;
  return <>
    <span className="hidden print:block">{label}</span>
    <button type="button" ref={refs.setReference} {...getReferenceProps()}
      aria-label={`Personenkarte für ${name}`}
      className="flex min-h-11 max-w-full items-center gap-2 rounded-lg text-left hover:underline focus-visible:outline-2 print:hidden">
      <span className="shrink-0"><PersonAvatar name={name} imageUrl={imageUrl} size={28} /></span>
      {label}
    </button>
    {open && <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
        <section ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()}
          aria-labelledby={heading}
          className="z-[100] max-h-[calc(100dvh-1.5rem)] w-[min(22.5rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl max-sm:!inset-x-3 max-sm:!bottom-3 max-sm:!top-auto max-sm:!w-auto max-sm:!transform-none dark:border-slate-700 dark:bg-slate-900 dark:text-white print:hidden">
          <button type="button" onClick={() => setOpen(false)} aria-label="Personenkarte schliessen"
            className="absolute right-1 top-1 grid size-11 place-items-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800">
            <X size={18} aria-hidden />
          </button>
          <div className="flex flex-wrap items-center gap-4 pr-5">
            <PersonAvatar name={name} imageUrl={imageUrl} size={96} />
            <div className="min-w-32 flex-1 [overflow-wrap:anywhere]">
              <h3 id={heading} className="text-lg font-semibold">{name}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">{club}</p>
            </div>
          </div>
          {(role || attendance) && <dl className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
            {role && <div><dt className="text-xs opacity-75">Rolle in der Sitzung</dt><dd className="[overflow-wrap:anywhere]">{role}</dd></div>}
            {attendance && <div><dt className="text-xs opacity-75">Teilnahme</dt><dd>{attendance}</dd></div>}
          </dl>}
        </section>
      </FloatingFocusManager>
    </FloatingPortal>}
  </>;
}
