"use client";
import Link from "next/link";
import {SwitchToggle} from "@/components/ui/SwitchToggle";
import type {ClubcornerConfirmationReview} from "@/lib/clubcorner/review-execution";
import s from "./MemberUpload.module.css";
export function ClubcornerImportConfirmation({review,approved,onApprove,onConfirm,onBack,busy}:{review:ClubcornerConfirmationReview;approved:boolean;onApprove:(value:boolean)=>void;onConfirm:()=>void;onBack:()=>void;busy:boolean}){
 const holds=<p>{review.counts.heldPeople??0} Personen und {review.counts.heldPlayers??0} Spielerregistrierungen bleiben zurückgestellt. Zurückgestellte Daten wurden nicht übernommen; ihre Quellenreferenzen und Gründe bleiben im Importverlauf erhalten.</p>;
 if(review.committed)return <section className={s.box}><header><div><h2>{review.replayed?"Import bereits übernommen":"Import abgeschlossen"}</h2><p>{review.counts.people} Personen wurden geprüft und ihre Zuordnungen übernommen.</p></div></header>{Boolean(review.counts.heldPeople||review.counts.heldPlayers)&&holds}<div className={s.bar}><Link href="/dashboard/mitglieder">Zur Mitgliederliste</Link><Link href="/dashboard/persons">Personen öffnen</Link></div></section>;
 return <section className={s.box} aria-busy={busy}><header><div><h2>Übernahme bestätigen</h2><p>Personen, Mitgliedschaften und Zuordnungen gemeinsam prüfen.</p></div></header>
  <div className={s.totals}><div>Personen<b>{review.counts.people}</b></div><div>Neu<b>{review.counts.newPeople}</b></div><div>Bestehend<b>{review.counts.existingPeople}</b></div></div>
  {Boolean(review.counts.heldPeople||review.counts.heldPlayers)&&holds}
  <ul><li>{review.counts.membershipSources} Mitgliedschaften</li><li>{review.counts.players} Kaderzuordnungen</li><li>{review.counts.staff} Teamfunktionen · {review.counts.functions} Vereinsfunktionen</li><li>{review.counts.contactSnapshots??0} neue Kontaktquellen · {review.counts.contactFields??0} ergänzte Kontaktfelder</li><li>{review.counts.newGuardians} neue Kontaktpersonen · {review.counts.guardianLinks} Beziehungen zu Erziehungsberechtigten</li></ul>
  <p>Bestehende Profildaten und abweichende Mitgliedschaften oder Beziehungen werden nicht überschrieben. Es entstehen keine Logins, Einladungen oder Veröffentlichungen. Eigene Kontaktdaten werden nach der gewählten Option ergänzt. Zusätzliche Exportfelder bleiben als geschützte Kontaktquelle erhalten; vorhandene Werte werden nicht überschrieben.</p>
  {review.issueCount>0?<p role="alert">{review.issueCount} offene Prüfpunkte. Bitte zur Vorschau zurückkehren und erneut zuordnen.</p>:<div className={s.notice}><SwitchToggle id="clubcorner-import-approved" label="Ich habe Personen, Mitgliedschaften und Zuordnungen geprüft." checked={approved} disabled={busy} onChange={onApprove}/></div>}
  <div className={s.bar}><button type="button" disabled={busy} onClick={onBack}>Zur Vorschau</button><button type="button" className={s.primary} disabled={busy||!approved||review.issueCount>0} onClick={onConfirm}>{busy?"Wird übernommen …":"Geprüfte Daten übernehmen"}</button></div>
 </section>;
}
