import type {DispatchData} from "./dispatch-report";

/** NEW is still passed separately. Only omit an empty, never-dispatched report;
 * keep all events, assignments, failures and decisions for the existing UI.
 * A current template ID alone has no user-facing detail for a NEW recipient.
 */
export function hasDispatchDetails(data:DispatchData):boolean{
 return data.mail!=="NEW"||data.failure||data.reason!==null||data.version!==null||data.answer!==null||data.renewal||data.memberships.length>0||data.events.length>0;
}
