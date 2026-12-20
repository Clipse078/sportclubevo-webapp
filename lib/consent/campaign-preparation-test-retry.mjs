// Disposable campaign acceptance only. Retrying inside the scoped transaction
// would reuse an aborted PostgreSQL snapshot. Restart the whole fixture instead.
import {isConsentSerializationFailure} from "./transaction-retry.ts";

export async function withSyntheticCampaignRollback(db,scenario){
 const rollback=new Error("Synthetic answer lifecycle rollback");
 let handoffStarted=false;
 for(let attempt=1;attempt<=3;attempt++){
  try{
   await db.$transaction(async tx=>{
    await scenario(tx,()=>{handoffStarted=true;});
    throw rollback;
   },{isolationLevel:"Serializable",timeout:15000});
  }catch(error){
   if(error===rollback)return attempt;
   // A fixture assertion, unknown commit outcome, timeout, or abort after even
   // a fake provider handoff is a failure, never a successful rollback or replay.
   if(handoffStarted||attempt===3||!isConsentSerializationFailure(error))throw error;
   continue;
  }
  throw Error("Synthetic campaign transaction unexpectedly committed");
 }
}
