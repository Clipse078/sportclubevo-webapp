import {canReviewConsentCampaign} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import {ConsentCampaignReview} from "./ConsentCampaignReview";
export async function ConsentCampaignPanel(){
 if(!await canReviewConsentCampaign())return null;
 return <ConsentCampaignReview persons={[]} remoteDirectory/>;
}
