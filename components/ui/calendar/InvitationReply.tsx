"use client";
import { SceClockField } from "@/components/sce/activity-datetime/SceClockField";
import { useState, useTransition } from "react";
import Link from "next/link";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { replyLabels, type InvitationChoice } from "@/lib/calendar/invitation-choices";
import { confirmInvitation } from "@/app/(admin)/dashboard/mein-programm/confirm-invitation";
import { workspaceInputClass } from "@/components/admin/meetings/workspace/meetingWorkspaceFieldClasses";

type View = { title:string; when:string; tenant:string; timeZone:string; people:{id:string;name:string;imageUrl?:string|null}[] };

export function InvitationReply({ receipt, initial, view }: { receipt:string; initial:string; view:View|null }) {
  const [choice,setChoice] = useState<InvitationChoice | null>(Object.hasOwn(replyLabels,initial) ? initial as InvitationChoice : null);
  const [subject,setSubject] = useState(view?.people.length === 1 ? view.people[0]!.id : "");
  const [local,setLocal] = useState("");
  const [pending,run] = useTransition();
  const [result,setResult] = useState<"saved"|"error"|null>(null);
  return <section className="sce-gradient-paper mx-auto my-8 max-w-lg space-y-5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-8">
    {!view ? <>
      <h1 className="text-xl font-semibold">Einladung nicht verfügbar</h1>
      <p>Prüfe dein Konto und deinen Verein. Der Termin könnte sich geändert haben oder bereits vorbei sein.</p>
    </> : <>
      <header className="space-y-2">
        <p className="text-sm font-semibold text-[var(--sce-primary)]">{view.tenant}</p>
        <h1 className="break-words text-2xl font-bold">{view.title}</h1>
        <p className="text-sm">{view.when} · {view.timeZone}</p>
      </header>
      <form className="space-y-5" onSubmit={e=>{
        e.preventDefault();
        if (!choice || !subject || pending) return;
        run(async()=>{
          try { setResult(await confirmInvitation(receipt,subject,choice,local) ? "saved" : "error"); }
          catch { setResult("error"); }
        });
      }}>
        <fieldset disabled={pending} className="min-w-0 space-y-2">
          {view.people.length > 1 && <legend className="mb-2 font-semibold">Für wen antwortest du?</legend>}
          {view.people.map(p=><label key={p.id} className="flex items-center gap-3 text-sm font-semibold">
            {view.people.length > 1 && <input type="radio" name="subject" checked={subject===p.id} onChange={()=>{setSubject(p.id);setResult(null);setLocal("");}} />}
            <PersonAvatar name={p.name} imageUrl={p.imageUrl}/>{p.name}
          </label>)}
        </fieldset>
        <fieldset disabled={pending} className="grid min-w-0 grid-cols-2 gap-2">
          <legend className="mb-3 font-semibold">Bist du dabei?</legend>
          {(Object.keys(replyLabels) as InvitationChoice[]).map(k=><button type="button" key={k} aria-pressed={choice===k}
            onClick={()=>{setChoice(k);setResult(null);}}
            className="min-h-12 rounded-xl border border-[var(--border)] px-2 py-2 text-sm font-semibold aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-[var(--sce-primary)] aria-pressed:text-white">
            {replyLabels[k]}
          </button>)}
        </fieldset>
        {choice==="PROPOSE" && <div className="space-y-2">
          <label className="block text-sm font-semibold">Neuer Beginn · {view.timeZone}
            <SceClockField withDate required disabled={pending} className={workspaceInputClass} value={local} onChange={clockText=>{setLocal(clockText);setResult(null);}}/>
          </label>
          <p className="text-sm">Dein Vorschlag wird mit «Vielleicht» gespeichert. Der Termin bleibt unverändert.</p>
        </div>}
        {result==="saved" ? <p role="status" className="font-semibold">Antwort gespeichert. Du kannst sie hier ändern.</p>
          : <button type="submit" disabled={pending || !subject || !choice} className={"w-full min-h-12 rounded-xl bg-[var(--sce-primary)] text-sm font-semibold text-white disabled:opacity-50"}>
            {pending ? "Wird gespeichert …" : "Antwort bestätigen"}
          </button>}
        {result==="error" && <p role="alert">Antwort nicht gespeichert. Prüfe die Einladung und gegebenenfalls die vorgeschlagene Zeit.</p>}
      </form>
    </>}
    <Link href="/dashboard/mein-programm" className="inline-block text-sm underline">Zu meinem Programm</Link>
  </section>;
}
