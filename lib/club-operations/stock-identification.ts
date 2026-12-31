// Scanned text never becomes a URL.
const idPattern=/^[\w-]{1,110}$/;
const barcodePattern=/^[A-Z0-9._-]{3,64}$/;
export function normalizeBarcode(raw:string):string|null {
  const cleaned=raw.trim();
  if(!/^[A-Za-z0-9._-]{3,64}$/.test(cleaned))return null;
  const code=cleaned.toUpperCase();
  return barcodePattern.test(code)?code:null;
}
export function stockQr(id:string):string{
  if(!idPattern.test(id))throw Error("Artikel-ID prüfen");
  return "SCE-STOCK:1:"+id;
}
export function parseStockCode(raw:unknown):{kind:"id"|"barcode";value:string}|null{
  if(typeof raw!=="string"||raw.length>150)return null;
  const code=raw.trim();
  if(code.startsWith("SCE-STOCK:1:")){
    const id=code.slice("SCE-STOCK:1:".length);
    return idPattern.test(id)?{kind:"id",value:id}:null;
  }
  const barcode=normalizeBarcode(code);
  return barcode?{kind:"barcode",value:barcode}:null;
}
