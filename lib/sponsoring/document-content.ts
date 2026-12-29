import "server-only";
import { fileTypeFromBuffer } from "file-type";
import { formats } from "./document-formats";

// Identify the stored bytes again on release, including PDFs filed before this change.
// This is format validation only. The separate clean verdict is still mandatory.
export async function documentContent(bytes: Uint8Array) {
  if (bytes.length < 8 || bytes.length > 3145728) return null;
  const body = Buffer.from(bytes);
  if (body.subarray(0, 5).toString("latin1") === "%PDF-") {
    return /^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(body.subarray(0,10).toString("latin1")) &&
      /%%EOF[\t\r\n ]*$/.test(body.subarray(-1024).toString("latin1"))
        ? { ext: "pdf", mime: "application/pdf" } : null;
  }
  try {
    const detected = await fileTypeFromBuffer(bytes);
    if (detected) {
      if (detected.ext === "pdf" || !Object.hasOwn(formats, detected.ext) || formats[detected.ext] !== detected.mime) return null;
      return detected;
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!text.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return null;
    return { ext: "txt", mime: "text/plain" };
  } catch { return null; }
}
