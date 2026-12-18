import type {CampaignReviewPerson} from "@/lib/consent/campaign-recipient-review";
import {canReviewConsentCampaign} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
import {ConsentCampaignReview} from "./ConsentCampaignReview";
export async function ConsentCampaignPanel({persons}:{persons:CampaignReviewPerson[]}){
 if(!await canReviewConsentCampaign())return null;
 return <ConsentCampaignReview persons={persons}/>;
}
