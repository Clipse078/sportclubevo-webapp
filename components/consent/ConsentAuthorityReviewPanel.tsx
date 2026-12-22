import {readPersonConsentReviews} from "@/app/(admin)/dashboard/persons/consent-review-actions";
import {ConsentAuthorityReviewList} from "./ConsentAuthorityReviewList";
export async function ConsentAuthorityReviewPanel({personId,compact=false}:{personId:string;compact?:boolean}){
 const result=await readPersonConsentReviews(personId);
 if(!result.ok)return null;
 if(compact)return <details open={result.items.length>0} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><summary className="cursor-pointer text-sm font-semibold">Medienfreigaben{result.items.length>0?" · "+result.items.length+" offene Prüfungen":""}</summary><div className="mt-3"><ConsentAuthorityReviewList personId={personId} initial={result}/></div></details>;
 return <ConsentAuthorityReviewList personId={personId} initial={result}/>;
}
