/** Prisma interactive transactions may expose SQL serialization conflicts as
 * either P2034 or raw-query P2010 with adapter-specific SQLSTATE metadata.
 * Only genuine serialization/write conflicts are stale operations; do not
 * swallow unrelated database, permission or application errors. */
function record(value:unknown):Record<string,unknown>|null {
  return value!==null&&typeof value==="object"?value as Record<string,unknown>:null;
}
const conflictSqlState=(value:unknown)=>value==="40001"||value==="40P01";
export function concurrentOperation(error:unknown):boolean {
  const e=record(error);
  if(!e)return false;
  if(e.code==="P2034")return true;
  if(e.code!=="P2010")return false;
  const meta=record(e.meta),adapter=record(meta?.driverAdapterError),cause=record(adapter?.cause);
  return conflictSqlState(meta?.code)||conflictSqlState(cause?.originalCode)||conflictSqlState(cause?.code)||cause?.kind==="TransactionWriteConflict";
}
