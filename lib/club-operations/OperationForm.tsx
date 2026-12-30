"use client";

import {useActionState, useEffect, useRef, startTransition, type ReactNode} from "react";
import type {OperationFailure} from "./operation-feedback";

export type OperationAction = (data:FormData) => Promise<OperationFailure | void>;

// Preserve the browser's controls on a rejected save. Never persist a draft in
// web storage, a query string or a server action response.
export function OperationForm({action,children,className,onPendingChange}:{
  action:OperationAction;
  children:ReactNode;
  className?:string;
  onPendingChange?:(pending:boolean)=>void;
}) {
  const alert = useRef<HTMLDivElement>(null);
  const [result, submit, pending] = useActionState(
    async (_:OperationFailure|null, data:FormData) => {
      try{return (await action(data)) || null}
      finally{onPendingChange?.(false)}
    }, null,
  );
  useEffect(()=>{
    if (result && !pending) alert.current?.focus();
  },[result,pending]);

  // Before hydration no inline flag is sent. The native server action then
  // always redirects, including on validation errors.
  return <form className={className} autoComplete="off" aria-busy={pending}
    action={action as (data:FormData)=>Promise<void>}
    onSubmit={event=>{
      event.preventDefault();
      if(pending || result?.stale)return;
      const button=(event.nativeEvent as SubmitEvent).submitter;
      const data=new FormData(event.currentTarget,button);
      data.set("_inline","yes");
      onPendingChange?.(true);
      startTransition(()=>submit(data));
    }}>
    <fieldset className="contents" disabled={pending||!!result?.stale}>
      {children}
    </fieldset>
    {pending?<p role="status" className="w-full text-[color:var(--text-2)] sm:col-span-full">Wird gespeichert …</p>:
      result&&<div role="alert" ref={alert} tabIndex={-1}
        className="w-full min-w-0 rounded-xl bg-amber-50 px-3 py-2 text-amber-950 outline-offset-2 sm:col-span-full">
        <strong>Nicht gespeichert.</strong> {result.message}
        {result.stale&&<div>
          <button type="button" className="min-h-11 text-left font-semibold underline" onClick={()=>window.location.reload()}>
            Eingaben verwerfen und neu laden
          </button>
        </div>}
      </div>}
  </form>;
}
