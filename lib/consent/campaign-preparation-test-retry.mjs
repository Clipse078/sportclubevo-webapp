// Disposable campaign acceptance only. Retrying inside the scoped transaction
// would reuse an aborted PostgreSQL snapshot. Restart the whole fixture instead.
import {setTimeout as delay} from "node:timers/promises";
import {isConsentSerializationFailure} from "./transaction-retry.ts";

// In production the claim, eligibility recheck, and lease cleanup are separate
// transactions. This fixture deliberately reuses an outer rollback snapshot;
// once it aborts, return the first confirmed abort instead of issuing SQL that
// masks it with 25P02. A bare 25P02 never qualifies for a retry.
function syntheticScope(tx){
 let abort;
 const run=async work=>{
  if(abort)throw abort;
  try{return await work();}
  catch(error){if(isConsentSerializationFailure(error))abort=error;throw error;}
 };
 return {run,db:{
  $transaction:work=>run(()=>work(tx)),
  consentInvitationDelivery:{updateMany:args=>run(()=>tx.consentInvitationDelivery.updateMany(args))},
 },assertUsable(){if(abort)throw abort;}};
}

export async function withSyntheticCampaignRollback(db,scenario){
 const rollback=new Error("Synthetic campaign lifecycle rollback");
 let handoffStarted=false;
 for(let attempt=1;attempt<=3;attempt++){
  try{
   await db.$transaction(async tx=>{
    const scope=syntheticScope(tx);
    await scenario(tx,()=>{handoffStarted=true;},scope);
    scope.assertUsable();
    throw rollback;
   },{isolationLevel:"Serializable",timeout:15000});
  }catch(error){
   if(error===rollback)return attempt;
   // A fixture assertion, unknown commit outcome, timeout, or abort after even
   // a fake provider handoff is a failure, never a successful rollback or replay.
   if(handoffStarted||attempt===3||!isConsentSerializationFailure(error))throw error;
   // Give overlapping disposable CI transactions a bounded opportunity to finish.
   await delay(50*attempt);
   continue;
  }
  throw Error("Synthetic campaign transaction unexpectedly committed");
 }
}
