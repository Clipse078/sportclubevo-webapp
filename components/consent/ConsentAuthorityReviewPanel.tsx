import {readPersonConsentReviews} from "@/app/(admin)/dashboard/persons/consent-review-actions";
import {ConsentAuthorityReviewList} from "./ConsentAuthorityReviewList";
export async function ConsentAuthorityReviewPanel({personId,compact=false,status}:{personId:string;compact?:boolean;status?:string|null}){
 const result=await readPersonConsentReviews(personId);
 if(!compact)return result.ok ? <ConsentAuthorityReviewList personId={personId} initial={result}/> : null;
 if(!result.ok && !status)return null;
 return (
   <section aria-label="Medienfreigaben" className="min-w-0 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
     <h2 className="font-semibold">Medienfreigaben</h2>
     {status && <div className="space-y-1">
       <p>Bilder und Videos · <strong>{status}</strong></p>
       <p className="text-[var(--muted)]">{status==="Zugestimmt"
         ? "Vereinswebsite, soziale Medien und gedruckte Vereinspublikationen. Bitte vor der Veröffentlichung auch den Bildkontext prüfen."
         : "Keine Veröffentlichung auf Grundlage dieser Erklärung."}</p>
     </div>}
     {result.ok && <ConsentAuthorityReviewList key={personId} personId={personId} initial={result}/>}
   </section>
 );
}
