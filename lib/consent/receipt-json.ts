/** Shared by the browser download and the platform seal. Only object keys are sorted. */
export function canonicalReceiptJson(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(canonicalReceiptJson).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonicalReceiptJson((value as Record<string,unknown>)[key])).join(",")+"}";
 const encoded=JSON.stringify(value);if(encoded===undefined)throw Error("Invalid receipt JSON");return encoded;
}
