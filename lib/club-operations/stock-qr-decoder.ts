import jsQR from "jsqr";
/** Local-only QR decoding; no image or video frame leaves this browser. */
export function decodeStockQr(image:ImageData):string|undefined {
  return jsQR(image.data,image.width,image.height)?.data;
}
