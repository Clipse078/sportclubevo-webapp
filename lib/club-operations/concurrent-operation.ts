/** Prisma 7's pg adapter can surface serialization failures in raw SQL as
 * P2010, not P2034. Classify only explicit transaction conflict evidence;
 * never swallow unrelated raw-query or integrity errors. */
const record=(value:unknown):Record<string,unknown>|undefined=>typeof value==="object"&&value!==null?value as Record<string,unknown>:undefined;
const sqlConflict=(code:unknown)=>code==="40001"||code==="40P01";
export function concurrentOperation(error:unknown):boolean {
  const e=record(error);
  if(e?.code==="P2034")return true;
  if(e?.code!=="P2010")return false;
  const meta=record(e.meta),adapter=record(meta?.driverAdapterError),cause=record(adapter?.cause);
  return sqlConflict(meta?.code)||sqlConflict(cause?.originalCode)||sqlConflict(cause?.code)||cause?.kind==="TransactionWriteConflict";
}
