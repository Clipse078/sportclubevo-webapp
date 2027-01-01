import {available,reserved,type Stock} from "./workflows";
export const trackingLabels={quantity:"Mengenbestand",serialized:"Serienartikel",consumable:"Verbrauchsmaterial"} as const;
export type TrackingMode=keyof typeof trackingLabels;
type TrackingStock={trackingMode?:TrackingMode;serialNumber?:string;stock:Stock;minimum?:number};
export function normalizedSerial(raw:string):string|null {
  const trimmed=raw.trim();
  return /^[A-Za-z0-9._-]{1,64}$/.test(trimmed)?trimmed.toUpperCase():null;
}
/** Legacy rows stay quantity tracked. No silently inferred serials or loans. */
export function assertTracking(item:TrackingStock):TrackingMode {
  const mode=item.trackingMode??"quantity";
  if(!Object.hasOwn(trackingLabels,mode))throw Error("Bestandsart prüfen");
  available(item.stock);
  if(mode==="serialized"){
    if(typeof item.serialNumber!=="string"||normalizedSerial(item.serialNumber)!==item.serialNumber||item.stock.total>1||(item.minimum??0)>1)throw Error("Serienbestand prüfen");
  }else if(item.serialNumber!==undefined)throw Error("Seriennummer nur bei Serienartikeln");
  if(mode==="consumable"&&(item.stock.repair!==0||Object.keys(item.stock.loans).length!==0||reserved(item.stock)!==0))throw Error("Verbrauchsmaterial nicht ausleihbar");
  return mode;
}
