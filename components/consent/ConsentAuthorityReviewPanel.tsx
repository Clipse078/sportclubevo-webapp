import {readPersonConsentReviews} from "@/app/(admin)/dashboard/persons/consent-review-actions";
import {ConsentAuthorityReviewList} from "./ConsentAuthorityReviewList";
export async function ConsentAuthorityReviewPanel({personId}:{personId:string}){
 const result=await readPersonConsentReviews(personId);
 if(!result.ok)return null;
 return <ConsentAuthorityReviewList personId={personId} initial={result}/>;
}
