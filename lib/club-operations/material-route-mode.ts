export type MaterialSearchParams=Record<string,string|string[]|undefined>;

/** Preserve query precedence: article detail and explicit creation win over
 * batch, and repeated query parameters are not interpreted as a command. */
export function isMaterialBatchRequest(params:MaterialSearchParams):boolean {
  const pick=(key:string)=>typeof params[key]==="string"?String(params[key]):"";
  const id=pick("item"),creating=pick("new")==="1"&&!id;
  return pick("batch")==="1"&&!id&&!creating;
}
