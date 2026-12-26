/** Retry-safe aborts only. Prisma driver adapters can nest PostgreSQL codes. */
const record=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==="object";
const aborted=(code:unknown)=>code==="40001"||code==="40P01";
export function isSerializationFailure(error:unknown):boolean{
 if(!record(error))return false;
 if(error.code==="P2034")return true;
 if(error.code==="P2010"){
  if(!record(error.meta))return false;
  if(aborted(error.meta.code))return true;
  const adapter=error.meta.driverAdapterError;
  return record(adapter)&&record(adapter.cause)&&aborted(adapter.cause.originalCode);
 }
 return error.name==="DriverAdapterError"&&record(error.cause)&&aborted(error.cause.originalCode);
}

// Keep the existing consent API for consumers and standalone Node rehearsals.
export { isSerializationFailure as isConsentSerializationFailure };
