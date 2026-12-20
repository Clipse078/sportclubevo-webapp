// Client-safe selection rules shared by the review controls and server actions.
// ANSWERED is a server-derived view of a response-confirmed initial HELD row;
// only PREPARED/UNCERTAIN can receive a fresh approval.
type QueueItem={state:string};
const exempt=(item:QueueItem)=>["SENT","ANSWERED"].includes(item.state);
const approvable=(item:QueueItem)=>["PREPARED","UNCERTAIN"].includes(item.state);
export function selectCampaignApprovalItems<T extends QueueItem>(items:readonly T[]):T[]|null{
 const selected=items.filter(approvable);
 return selected.length&&items.every(item=>approvable(item)||exempt(item))?selected:null;
}
export function selectCampaignPendingItems<T extends QueueItem>(items:readonly T[]):T[]{
 return items.filter(item=>["PREPARED","UNCERTAIN","SENDING"].includes(item.state));
}
export function selectReviewedCampaignDeliveryItems<T extends QueueItem&{reviewed:boolean}>(items:readonly T[]):T[]|null{
 return items.every(item=>exempt(item)||item.reviewed)?selectCampaignPendingItems(items):null;
}
